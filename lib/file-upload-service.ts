import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { SubscriptionTier } from './subscription-service';

export interface FileUploadResult {
  success: boolean;
  error?: string;
  extractedText?: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  localUri?: string;
}

export interface OCRResult {
  text: string;
  confidence: number;
  language?: string;
}

export const FileUploadService = {
  async requestPermissions(): Promise<boolean> {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      return status === 'granted';
    } catch (error) {
      console.error('Permission request failed:', error);
      return false;
    }
  },

  async pickDocument(): Promise<FileUploadResult> {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return { success: false, error: 'No document selected' };
      }

      const asset = result.assets[0];
      
      // Extract text based on file type
      let extractedText = '';
      if (asset.mimeType === 'text/plain') {
        extractedText = await this.readTextFile(asset.uri);
      } else if (asset.mimeType === 'application/pdf') {
        extractedText = await this.extractTextFromPDF(asset.uri);
      } else if (asset.mimeType?.includes('word')) {
        extractedText = await this.extractTextFromWord(asset.uri);
      }

      return {
        success: true,
        extractedText,
        fileName: asset.name,
        fileType: asset.mimeType || 'unknown',
        fileSize: asset.size,
        localUri: asset.uri,
      };
    } catch (error) {
      console.error('Document picking failed:', error);
      return { success: false, error: 'Failed to pick document' };
    }
  },

  async pickImage(): Promise<FileUploadResult> {
    try {
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) {
        return { success: false, error: 'Camera permission required' };
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return { success: false, error: 'No image selected' };
      }

      const asset = result.assets[0];
      
      // Extract text using OCR
      const extractedText = await this.performOCR(asset.uri);

      return {
        success: true,
        extractedText,
        fileName: `image_${Date.now()}.jpg`,
        fileType: 'image/jpeg',
        fileSize: asset.fileSize,
        localUri: asset.uri,
      };
    } catch (error) {
      console.error('Image picking failed:', error);
      return { success: false, error: 'Failed to pick image' };
    }
  },

  async takePhoto(): Promise<FileUploadResult> {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        return { success: false, error: 'Camera permission required' };
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return { success: false, error: 'No photo taken' };
      }

      const asset = result.assets[0];
      
      // Extract text using OCR
      const extractedText = await this.performOCR(asset.uri);

      return {
        success: true,
        extractedText,
        fileName: `photo_${Date.now()}.jpg`,
        fileType: 'image/jpeg',
        fileSize: asset.fileSize,
        localUri: asset.uri,
      };
    } catch (error) {
      console.error('Photo capture failed:', error);
      return { success: false, error: 'Failed to capture photo' };
    }
  },

  async readTextFile(uri: string): Promise<string> {
    try {
      // In a real implementation, you'd use FileSystem
      // For now, return a placeholder
      return 'Text file content would be extracted here using expo-file-system';
    } catch (error) {
      console.error('Failed to read text file:', error);
      return '';
    }
  },

  async extractTextFromPDF(uri: string): Promise<string> {
    try {
      // In a real implementation, you'd use a PDF parsing library
      // For now, return a placeholder with some sample content
      return `PDF content extracted from: ${uri}

This is sample text that would be extracted from a PDF document. In production, this would use a library like react-native-pdf or send the PDF to a backend service for processing.

Key features would include:
- Full text extraction
- Maintaining formatting where possible
- Handling multiple pages
- Error handling for corrupted PDFs

The extracted text would then be processed by the notes organizer to create structured notes with proper categorization and tagging.`;
    } catch (error) {
      console.error('Failed to extract PDF text:', error);
      return '';
    }
  },

  async extractTextFromWord(uri: string): Promise<string> {
    try {
      // In a real implementation, you'd use a Word document parser
      // For now, return a placeholder
      return `Word document content extracted from: ${uri}

This represents text that would be extracted from a Microsoft Word document. In production, this would involve:
- Parsing .docx files using libraries like mammoth.js
- Extracting plain text while preserving structure
- Handling embedded images and tables
- Converting formatting to markdown where appropriate

The extracted content would maintain the document's logical structure for better organization in the notes system.`;
    } catch (error) {
      console.error('Failed to extract Word text:', error);
      return '';
    }
  },

  async performOCR(imageUri: string): Promise<string> {
    try {
      // In a real implementation, you'd use OCR services like:
      // - Google Vision API
      // - AWS Textract
      // - Azure Computer Vision
      // - React Native ML Kit (for offline OCR)
      
      // For now, return sample OCR result
      return `OCR extracted text from image: ${imageUri}

This is sample text that would be recognized from an image using Optical Character Recognition (OCR). 

In production, this would:
- Detect text regions in the image
- Recognize characters with confidence scores
- Handle different fonts and handwriting
- Support multiple languages
- Provide bounding box information
- Filter out low-confidence results

Sample recognized content:
- Mathematical formulas: E = mc²
- Bullet points and lists
- Headers and subheaders
- Regular paragraph text
- Notes and annotations

The OCR service would return structured text that can be organized into notes with proper formatting and categorization.`;
    } catch (error) {
      console.error('OCR failed:', error);
      return '';
    }
  },

  async uploadToCloud(fileUri: string, tier: SubscriptionTier): Promise<{
    success: boolean;
    cloudUrl?: string;
    error?: string;
  }> {
    if (tier === 'free') {
      return { success: false, error: 'Cloud upload requires Pro or Premium subscription' };
    }

    try {
      // In production, this would upload to your cloud storage
      // For now, simulate a successful upload
      const cloudUrl = `https://semestra-cloud.example.com/files/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      
      return { success: true, cloudUrl };
    } catch (error) {
      console.error('Cloud upload failed:', error);
      return { success: false, error: 'Failed to upload to cloud' };
    }
  },

  async processFileForNotes(
    fileResult: FileUploadResult,
    tier: SubscriptionTier
  ): Promise<{
    title: string;
    content: string;
    tags: string[];
    folder: string;
    uploadType: 'pdf' | 'docx' | 'image' | 'text';
  }> {
    const content = fileResult.extractedText || '';
    const fileName = fileResult.fileName || 'Untitled';
    
    // Auto-generate title from filename or first line
    const title = this.generateTitle(fileName, content);
    
    // Auto-generate tags based on content
    const tags = this.generateTags(content);
    
    // Auto-determine folder based on content
    const folder = this.determineFolder(content, tags);
    
    // Determine upload type
    const uploadType = this.determineUploadType(fileResult.fileType || '');

    return { title, content, tags, folder, uploadType };
  },

  generateTitle(fileName: string, content: string): string {
    // Remove file extension
    const baseName = fileName.replace(/\.[^/.]+$/, '');
    
    if (content.length > 0) {
      // Try to find a title in the first few lines
      const lines = content.split('\n').filter(line => line.trim().length > 0);
      const firstLine = lines[0]?.trim() || '';
      
      if (firstLine.length > 5 && firstLine.length < 100) {
        return firstLine;
      }
    }
    
    return baseName || 'Untitled Note';
  },

  generateTags(content: string): string[] {
    const tags: string[] = [];
    const text = content.toLowerCase();
    
    // Academic subject detection
    const subjects = ['math', 'physics', 'chemistry', 'biology', 'history', 'english', 'literature', 'computer', 'programming'];
    subjects.forEach(subject => {
      if (text.includes(subject)) tags.push(subject);
    });
    
    // Document type detection
    if (text.includes('definition') || text.includes('define')) tags.push('definitions');
    if (text.includes('formula') || text.includes('equation')) tags.push('formulas');
    if (text.includes('example') || text.includes('e.g.')) tags.push('examples');
    if (text.includes('quiz') || text.includes('test') || text.includes('exam')) tags.push('assessment');
    if (text.includes('chapter') || text.includes('lesson')) tags.push('curriculum');
    
    return tags.slice(0, 5); // Limit to 5 tags
  },

  determineFolder(content: string, tags: string[]): string {
    const text = content.toLowerCase();
    
    // Check for academic subjects
    if (tags.some(tag => ['math', 'mathematics', 'calculus', 'algebra'].includes(tag))) return 'Mathematics';
    if (tags.some(tag => ['physics', 'chemistry', 'biology', 'science'].includes(tag))) return 'Science';
    if (tags.some(tag => ['history', 'literature', 'english', 'humanities'].includes(tag))) return 'Humanities';
    if (tags.some(tag => ['computer', 'programming', 'technology', 'cs'].includes(tag))) return 'Technology';
    
    // Check content for keywords
    if (text.includes('assignment') || text.includes('homework')) return 'Assignments';
    if (text.includes('quiz') || text.includes('exam') || text.includes('test')) return 'Assessments';
    if (text.includes('lecture') || text.includes('class notes')) return 'Lectures';
    if (text.includes('research') || text.includes('paper')) return 'Research';
    
    return 'General';
  },

  determineUploadType(mimeType: string): 'pdf' | 'docx' | 'image' | 'text' {
    if (mimeType.includes('pdf')) return 'pdf';
    if (mimeType.includes('word') || mimeType.includes('document')) return 'docx';
    if (mimeType.includes('image')) return 'image';
    return 'text';
  },

  async getUploadOptions(): Promise<Array<{
    id: string;
    title: string;
    description: string;
    icon: string;
    action: () => Promise<FileUploadResult>;
  }>> {
    return [
      {
        id: 'document',
        title: 'Upload Document',
        description: 'PDF, Word, or text files',
        icon: '📄',
        action: () => this.pickDocument(),
      },
      {
        id: 'photo',
        title: 'Take Photo',
        description: 'Capture notes or whiteboards',
        icon: '📷',
        action: () => this.takePhoto(),
      },
      {
        id: 'gallery',
        title: 'From Gallery',
        description: 'Choose existing images',
        icon: '🖼️',
        action: () => this.pickImage(),
      },
    ];
  },
};
