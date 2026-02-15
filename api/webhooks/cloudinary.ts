// Cloudinary Webhook Handler for React Native
// Handles file upload events and triggers AI processing

import { azureOpenAI } from '@/lib/azure-openai';
import { cloudinaryClient } from '@/lib/cloudinary';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface CloudinaryWebhookPayload {
  notification_type: string;
  public_id: string;
  resource_type: string;
  type: string;
  format: string;
  version: number;
  url: string;
  secure_url: string;
  size: number;
  bytes: number;
  etag: string;
  created_at: string;
  access_mode: string;
  original_filename: string;
  pages?: number;
  context?: Record<string, string>;
  info?: {
    ocr?: {
      adv_ocr?: {
        data: Array<{
          textBlocks: Array<{
            text: string;
            x: number;
            y: number;
            width: number;
            height: number;
          }>;
        }>;
      };
    };
    categorization?: {
      google_tagging?: {
        tags: Array<{
          tag: string;
          confidence: number;
        }>;
      };
    };
  };
}

// React Native compatible webhook handler
// This should be deployed as a serverless function, not run in the mobile app

export async function handleCloudinaryWebhook(request: Request) {
  try {
    const body = await request.text();
    const signature = request.headers.get('x-cld-signature');
    const timestamp = request.headers.get('x-cld-timestamp');

    // Validate webhook signature
    if (!signature || !timestamp) {
      return new Response(
        JSON.stringify({ error: 'Missing signature or timestamp' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const isValid = cloudinaryClient.validateWebhookSignature(body, signature, timestamp);
    if (!isValid) {
      return new Response(
        JSON.stringify({ error: 'Invalid webhook signature' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const payload: CloudinaryWebhookPayload = JSON.parse(body);
    console.log('Cloudinary webhook received:', payload.notification_type);

    // Handle different notification types
    switch (payload.notification_type) {
      case 'upload':
        await handleFileUpload(payload);
        break;
      case 'delete':
        await handleFileDelete(payload);
        break;
      default:
        console.log('Unhandled webhook type:', payload.notification_type);
    }

    return new Response(
      JSON.stringify({ received: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Cloudinary webhook error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

async function handleFileUpload(payload: CloudinaryWebhookPayload) {
  try {
    // Extract unit ID from context or filename
    const unitId = payload.context?.unitId || extractUnitIdFromPath(payload.public_id);
    if (!unitId) {
      console.error('No unit ID found in upload payload');
      return;
    }

    // Verify unit exists
    const unit = await prisma.unit.findUnique({
      where: { id: unitId },
      include: { semester: true },
    });

    if (!unit) {
      console.error('Unit not found:', unitId);
      return;
    }

    // Extract OCR text if available
    let extractedText = '';
    if (payload.info?.ocr?.adv_ocr?.data?.[0]?.textBlocks) {
      extractedText = payload.info.ocr.adv_ocr.data[0].textBlocks
        .map(block => block.text)
        .join('\n');
    }

    // Extract tags from categorization
    const tags = payload.info?.categorization?.google_tagging?.tags
      ?.filter((tag: { tag: string; confidence: number }) => tag.confidence > 0.7)
      ?.map((tag: { tag: string; confidence: number }) => tag.tag) || [];

    // Determine file category
    const category = determineFileCategory(payload.original_filename, tags, extractedText);

    // Update or create file record in database
    const fileRecord = await prisma.file.upsert({
      where: {
        unitId_title: {
          unitId,
          title: payload.original_filename,
        },
      },
      update: {
        fileUrl: payload.secure_url,
        fileType: mapFileType(payload.format),
        fileSize: payload.bytes,
        tags,
        category,
        description: extractedText.substring(0, 500), // First 500 chars as preview
      },
      create: {
        id: generateFileId(),
        unitId,
        uploaderId: payload.context?.uploaderId || '',
        title: payload.original_filename,
        description: extractedText.substring(0, 500),
        fileUrl: payload.secure_url,
        fileType: mapFileType(payload.format),
        fileSize: payload.bytes,
        tags,
        category,
      },
    });

    // Trigger AI processing if text was extracted
    if (extractedText && extractedText.length > 100) {
      await triggerAIProcessing(fileRecord.id, extractedText, unitId, payload.original_filename);
    }

    console.log('File upload processed:', fileRecord.id);
  } catch (error) {
    console.error('Error handling file upload:', error);
  }
}

async function handleFileDelete(payload: CloudinaryWebhookPayload) {
  try {
    // Find and delete file record from database
    const fileRecord = await prisma.file.findFirst({
      where: { fileUrl: payload.secure_url },
    });

    if (fileRecord) {
      // Delete associated embeddings
      await prisma.documentEmbedding.deleteMany({
        where: { fileId: fileRecord.id },
      });

      // Delete file record
      await prisma.file.delete({
        where: { id: fileRecord.id },
      });

      console.log('File deletion processed:', fileRecord.id);
    }
  } catch (error) {
    console.error('Error handling file delete:', error);
  }
}

async function triggerAIProcessing(fileId: string, text: string, unitId: string, fileName: string) {
  try {
    // Generate embeddings for the document
    const chunks = chunkText(text, 1000); // 1000 character chunks
    const embeddingPromises = chunks.map(async (chunk, index) => {
      const embeddingResponse = await azureOpenAI.createEmbedding(chunk);
      const embedding = embeddingResponse.data[0].embedding;

      return prisma.documentEmbedding.create({
        data: {
          id: generateEmbeddingId(),
          fileId,
          unitId,
          chunkText: chunk,
          chunkIndex: index,
          embedding,
        },
      });
    });

    await Promise.all(embeddingPromises);

    // Extract additional metadata using AI
    const topics = await azureOpenAI.extractFileTopics(text, fileName);
    
    // Update file with AI-generated insights
    await prisma.file.update({
      where: { id: fileId },
      data: {
        description: text.substring(0, 1000),
        tags: topics.split(',').map((tag: string) => tag.trim()).filter(Boolean),
      },
    });

    console.log('AI processing completed for file:', fileId);
  } catch (error) {
    console.error('Error in AI processing:', error);
  }
}

// Helper functions
function extractUnitIdFromPath(publicId: string): string | null {
  // Extract unit ID from path like "unit_abc123/filename.pdf"
  const parts = publicId.split('/');
  if (parts.length >= 2 && parts[0].startsWith('unit_')) {
    return parts[0].replace('unit_', '');
  }
  return null;
}

function determineFileCategory(filename: string, tags: string[], text: string): string {
  const name = filename.toLowerCase();
  const textLower = text.toLowerCase();
  const tagsLower = tags.join(' ').toLowerCase();

  // Check for exam indicators
  if (name.includes('exam') || name.includes('test') || name.includes('cat') || 
      textLower.includes('examination') || textLower.includes('assessment')) {
    return 'EXAM';
  }

  // Check for assignment indicators
  if (name.includes('assignment') || name.includes('homework') || name.includes('project') ||
      textLower.includes('submit') || textLower.includes('deadline')) {
    return 'ASSIGNMENT';
  }

  // Check for slides indicators
  if (name.includes('slide') || name.includes('ppt') || name.includes('presentation') ||
      tagsLower.includes('presentation') || tagsLower.includes('slides')) {
    return 'SLIDES';
  }

  // Default to notes
  return 'NOTES';
}

function mapFileType(format: string): string {
  const formatLower = format.toLowerCase();
  
  switch (formatLower) {
    case 'pdf':
      return 'PDF';
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif':
      return 'IMAGE';
    case 'doc':
    case 'docx':
    case 'txt':
    case 'rtf':
      return 'DOCUMENT';
    case 'ppt':
    case 'pptx':
      return 'SLIDES';
    default:
      return 'OTHER';
  }
}

function chunkText(text: string, chunkSize: number): string[] {
  const chunks: string[] = [];
  let currentChunk = '';

  // Split by paragraphs first
  const paragraphs = text.split('\n\n');
  
  for (const paragraph of paragraphs) {
    if (currentChunk.length + paragraph.length > chunkSize) {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
        currentChunk = '';
      }
      
      // If paragraph itself is too long, split it
      if (paragraph.length > chunkSize) {
        const words = paragraph.split(' ');
        let tempChunk = '';
        
        for (const word of words) {
          if (tempChunk.length + word.length + 1 > chunkSize) {
            if (tempChunk) {
              chunks.push(tempChunk.trim());
              tempChunk = '';
            }
          }
          tempChunk += (tempChunk ? ' ' : '') + word;
        }
        
        if (tempChunk) {
          currentChunk = tempChunk;
        }
      } else {
        currentChunk = paragraph;
      }
    } else {
      currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
    }
  }
  
  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }
  
  return chunks.filter(chunk => chunk.length > 50); // Filter out very small chunks
}

function generateFileId(): string {
  return `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

function generateEmbeddingId(): string {
  return `embed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Webhook verification endpoint for testing
export async function handleCloudinaryWebhookTest(request: Request) {
  return new Response(
    JSON.stringify({
      status: 'Cloudinary webhook endpoint is active',
      timestamp: new Date().toISOString(),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}
