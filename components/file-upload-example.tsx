// File Upload Component Example
// Shows how to upload through the backend storage API

import React, { useState } from 'react';
import { Button, Text, View, ActivityIndicator } from 'react-native';
import { Alert } from '@/lib/alert';
import { r2FileUploadService, R2UploadOptions } from '../lib/r2-file-upload';

interface FileUploadExampleProps {
  unitId: string;
  userId: string;
  onUploadComplete?: (fileId: string) => void;
}

export const FileUploadExample: React.FC<FileUploadExampleProps> = ({
  unitId,
  userId,
  onUploadComplete,
}) => {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<string>('');

  const uploadFile = async (file: File) => {
    if (!unitId || !userId) {
      Alert.alert('Error', 'Unit ID and User ID are required');
      return;
    }

    setUploading(true);
    setProgress('Preparing upload...');

    try {
      const uploadOptions: R2UploadOptions = {
        unitId,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        description: 'Uploaded through backend storage API',
        category: 'NOTES',
        tags: ['mobile-upload', 'backend-api'],
      };

      setProgress('Uploading file...');
      
      const result = await r2FileUploadService.uploadFile(file, uploadOptions);
      
      setProgress('Upload complete!');
      
      Alert.alert(
        'Success',
        `File uploaded successfully!\n\nFile ID: ${result.fileId}`,
        [
          { text: 'OK', onPress: () => onUploadComplete?.(result.fileId) }
        ]
      );

    } catch (error) {
      console.error('Upload failed:', error);
      Alert.alert('Upload Failed', error.message);
    } finally {
      setUploading(false);
      setProgress('');
    }
  };

  const handleFileSelect = () => {
    // In a real app, you'd use a file picker like react-native-document-picker
    // For this example, we'll create a mock file
    const mockFile = new File(['test content'], 'test-document.pdf', {
      type: 'application/pdf',
    });
    
    uploadFile(mockFile);
  };

  const testStorageHealth = async () => {
    try {
      const health = await r2FileUploadService.checkStorageHealth();
      
      Alert.alert(
        'Storage Health',
        `Accessible: ${health.accessible}\nBucket: ${health.bucket?.name || 'Unknown'}\nPublic URL: ${health.bucket?.publicUrl || 'Unknown'}`
      );
    } catch (error) {
      Alert.alert('Health Check Failed', error.message);
    }
  };

  return (
    <View style={{ padding: 16 }}>
      <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 16 }}>
        File Upload Example
      </Text>

      <View style={{ marginBottom: 16 }}>
        <Text>Storage: Backend API</Text>
        <Text>Unit ID: {unitId}</Text>
        <Text>User ID: {userId}</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
        <Button
          title="Test Health"
          onPress={testStorageHealth}
        />
      </View>

      <Button
        title={uploading ? 'Uploading...' : 'Upload Test File'}
        onPress={handleFileSelect}
        disabled={uploading || !unitId || !userId}
      />

      {uploading && (
        <View style={{ marginTop: 16, alignItems: 'center' }}>
          <ActivityIndicator size="small" />
          <Text style={{ marginTop: 8 }}>{progress}</Text>
        </View>
      )}

      <View style={{ marginTop: 24, padding: 12, backgroundColor: '#f5f5f5' }}>
        <Text style={{ fontSize: 14, fontWeight: 'bold', marginBottom: 8 }}>
          Usage Instructions:
        </Text>
        <Text style={{ fontSize: 12, marginBottom: 4 }}>
          1. Uploads go through the backend storage API
        </Text>
        <Text style={{ fontSize: 12, marginBottom: 4 }}>
          2. Test storage health through the backend
        </Text>
        <Text style={{ fontSize: 12, marginBottom: 4 }}>
          3. Upload a test file to verify functionality
        </Text>
        <Text style={{ fontSize: 12 }}>
          4. Check backend logs for detailed operation info
        </Text>
      </View>
    </View>
  );
};

// Example usage in your app:
/*
import { FileUploadExample } from './components/file-upload-example';

// In your screen component:
<FileUploadExample
  unitId="your-unit-id"
  userId="current-user-id"
  onUploadComplete={(fileId) => {
    console.log('File uploaded:', fileId);
    // Navigate to file details or refresh file list
  }}
/>
*/
