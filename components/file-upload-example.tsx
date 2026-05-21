// File Upload Component Example
// Shows how to use the unified file upload service with R2

import React, { useState } from 'react';
import { Alert, Button, Text, View, ActivityIndicator } from 'react-native';
import { unifiedFileUploadService, UploadOptions } from '../lib/unified-file-upload';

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
  const [storageMode, setStorageMode] = useState<'r2' | 'current'>('current');

  const checkStorageMode = () => {
    const mode = unifiedFileUploadService.getStorageMode();
    setStorageMode(mode);
  };

  const switchToR2 = () => {
    unifiedFileUploadService.enableR2Storage();
    checkStorageMode();
    Alert.alert('Storage Mode', 'Switched to R2 storage for new uploads');
  };

  const switchToCurrent = () => {
    unifiedFileUploadService.disableR2Storage();
    checkStorageMode();
    Alert.alert('Storage Mode', 'Switched back to current storage');
  };

  const uploadFile = async (file: File) => {
    if (!unitId || !userId) {
      Alert.alert('Error', 'Unit ID and User ID are required');
      return;
    }

    setUploading(true);
    setProgress('Preparing upload...');

    try {
      const uploadOptions: UploadOptions = {
        unitId,
        uploaderId: userId,
        fileName: file.name,
        description: `Uploaded via ${storageMode} storage`,
        category: 'NOTES',
        tags: ['mobile-upload', storageMode],
      };

      setProgress('Uploading file...');
      
      const result = await unifiedFileUploadService.uploadFile(file, uploadOptions);
      
      setProgress('Upload complete!');
      
      Alert.alert(
        'Success',
        `File uploaded successfully!\n\nFile ID: ${result.fileId}\nStorage: ${storageMode}`,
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
    if (storageMode !== 'r2') {
      Alert.alert('Info', 'Switch to R2 mode to test storage health');
      return;
    }

    try {
      const health = await unifiedFileUploadService.checkStorageHealth();
      
      Alert.alert(
        'Storage Health',
        `Accessible: ${health.accessible}\nBucket: ${health.bucket?.name || 'Unknown'}\nPublic URL: ${health.bucket?.publicUrl || 'Unknown'}`
      );
    } catch (error) {
      Alert.alert('Health Check Failed', error.message);
    }
  };

  React.useEffect(() => {
    checkStorageMode();
  }, []);

  return (
    <View style={{ padding: 16 }}>
      <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 16 }}>
        File Upload Example
      </Text>

      <View style={{ marginBottom: 16 }}>
        <Text>Current Storage Mode: {storageMode.toUpperCase()}</Text>
        <Text>Unit ID: {unitId}</Text>
        <Text>User ID: {userId}</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
        <Button
          title="Use R2 Storage"
          onPress={switchToR2}
          disabled={storageMode === 'r2'}
        />
        <Button
          title="Use Current Storage"
          onPress={switchToCurrent}
          disabled={storageMode === 'current'}
        />
        <Button
          title="Test Health"
          onPress={testStorageHealth}
          disabled={storageMode !== 'r2'}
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
          1. Switch between R2 and current storage modes
        </Text>
        <Text style={{ fontSize: 12, marginBottom: 4 }}>
          2. Test R2 storage health (R2 mode only)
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
