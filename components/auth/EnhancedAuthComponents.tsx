// Enhanced Authentication UI Components
// Super Admin, Class Rep Registration, Student Join, and Password Management

import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { enhancedAuthService } from '../../lib/enhanced-auth';

interface AuthScreenProps {
  onAuthSuccess: (user: any) => void;
}

// Super Admin Login Component
export const SuperAdminLogin: React.FC<AuthScreenProps> = ({ onAuthSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    setLoading(true);
    try {
      const result = await enhancedAuthService.authenticateSuperAdmin(email, password);
      
      if (result.success) {
        onAuthSuccess(result.user);
      } else {
        Alert.alert('Login Failed', result.error || 'Authentication failed');
      }
    } catch (error) {
      Alert.alert('Error', 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Super Admin Login</Text>
      <Text style={styles.subtitle}>Semestra Administration</Text>
      
      <TextInput
        style={styles.input}
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      
      <TextInput
        style={styles.input}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />
      
      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleLogin}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Login</Text>
        )}
      </TouchableOpacity>
    </View>
  );
};

// Class Rep Registration Component
export const ClassRepRegistration: React.FC = () => {
  const [formData, setFormData] = useState({
    email: '',
    fullName: '',
    studentId: '',
    institutionEmail: '',
    department: '',
    cohort: '',
  });
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    const { email, fullName, studentId, institutionEmail, department, cohort } = formData;
    
    if (!email || !fullName || !studentId || !institutionEmail || !department || !cohort) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    setLoading(true);
    try {
      const result = await enhancedAuthService.registerClassRep({
        email,
        fullName,
        studentId,
        institutionEmail,
        department,
        cohort,
      });
      
      Alert.alert(
        result.success ? 'Success' : 'Error',
        result.message,
        [{ text: 'OK' }]
      );
    } catch (error) {
      Alert.alert('Error', 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Class Representative Registration</Text>
      <Text style={styles.subtitle}>Awaiting Super Admin Verification</Text>
      
      <TextInput
        style={styles.input}
        placeholder="Personal Email"
        value={formData.email}
        onChangeText={(text) => setFormData(prev => ({ ...prev, email: text }))}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      
      <TextInput
        style={styles.input}
        placeholder="Full Name"
        value={formData.fullName}
        onChangeText={(text) => setFormData(prev => ({ ...prev, fullName: text }))}
      />
      
      <TextInput
        style={styles.input}
        placeholder="Student ID"
        value={formData.studentId}
        onChangeText={(text) => setFormData(prev => ({ ...prev, studentId: text }))}
      />
      
      <TextInput
        style={styles.input}
        placeholder="Institution Email (.edu)"
        value={formData.institutionEmail}
        onChangeText={(text) => setFormData(prev => ({ ...prev, institutionEmail: text }))}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      
      <TextInput
        style={styles.input}
        placeholder="Department"
        value={formData.department}
        onChangeText={(text) => setFormData(prev => ({ ...prev, department: text }))}
      />
      
      <TextInput
        style={styles.input}
        placeholder="Cohort (e.g., Class of 2026)"
        value={formData.cohort}
        onChangeText={(text) => setFormData(prev => ({ ...prev, cohort: text }))}
      />
      
      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleRegister}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Submit Registration</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
};

// Student Join Request Component
export const StudentJoinRequest: React.FC<{ unitId: string }> = ({ unitId }) => {
  const [formData, setFormData] = useState({
    email: '',
    fullName: '',
    studentId: '',
    message: '',
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    const { email, fullName, studentId, message } = formData;
    
    if (!email || !fullName || !studentId) {
      Alert.alert('Error', 'Please fill in all required fields');
      return;
    }

    setLoading(true);
    try {
      const result = await enhancedAuthService.requestToJoinClass({
        email,
        fullName,
        studentId,
        unitId,
        message,
      });
      
      Alert.alert(
        result.success ? 'Success' : 'Error',
        result.message,
        [{ text: 'OK' }]
      );
      
      if (result.success) {
        setFormData({ email: '', fullName: '', studentId: '', message: '' });
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to submit join request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Request to Join Class</Text>
      <Text style={styles.subtitle}>Submit your request to the class representative</Text>
      
      <TextInput
        style={styles.input}
        placeholder="Email"
        value={formData.email}
        onChangeText={(text) => setFormData(prev => ({ ...prev, email: text }))}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      
      <TextInput
        style={styles.input}
        placeholder="Full Name"
        value={formData.fullName}
        onChangeText={(text) => setFormData(prev => ({ ...prev, fullName: text }))}
      />
      
      <TextInput
        style={styles.input}
        placeholder="Student ID"
        value={formData.studentId}
        onChangeText={(text) => setFormData(prev => ({ ...prev, studentId: text }))}
      />
      
      <TextInput
        style={[styles.input, styles.textArea]}
        placeholder="Message to Class Representative (optional)"
        value={formData.message}
        onChangeText={(text) => setFormData(prev => ({ ...prev, message: text }))}
        multiline
        numberOfLines={4}
      />
      
      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleSubmit}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Submit Request</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
};

// Invitation Link Join Component
export const InvitationJoin: React.FC = () => {
  const [token, setToken] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    email: '',
    fullName: '',
    studentId: '',
  });
  const [loading, setLoading] = useState(false);

  const handleTokenSubmit = () => {
    if (!token.trim()) {
      Alert.alert('Error', 'Please enter an invitation token');
      return;
    }
    setShowForm(true);
  };

  const handleJoin = async () => {
    const { email, fullName, studentId } = formData;
    
    if (!email || !fullName || !studentId) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    setLoading(true);
    try {
      const result = await enhancedAuthService.processInvitationJoin(
        token.trim(),
        email,
        fullName,
        studentId
      );
      
      if (result.success && result.credentials) {
        Alert.alert(
          'Account Created Successfully!',
          `Your temporary password is: ${result.credentials.temporaryPassword}\\n\\nPlease save this password and login to change it.`,
          [
            { text: 'OK', onPress: () => console.log('Navigate to login') }
          ]
        );
      } else {
        Alert.alert('Error', result.message);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to process invitation');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Join Class with Invitation</Text>
      <Text style={styles.subtitle}>Enter your invitation link token</Text>
      
      <TextInput
        style={styles.input}
        placeholder="Invitation Token"
        value={token}
        onChangeText={setToken}
        autoCapitalize="none"
      />
      
      <TouchableOpacity
        style={styles.button}
        onPress={handleTokenSubmit}
      >
        <Text style={styles.buttonText}>Continue</Text>
      </TouchableOpacity>

      {showForm && (
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Complete Your Registration</Text>
          
          <TextInput
            style={styles.input}
            placeholder="Email"
            value={formData.email}
            onChangeText={(text) => setFormData(prev => ({ ...prev, email: text }))}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          
          <TextInput
            style={styles.input}
            placeholder="Full Name"
            value={formData.fullName}
            onChangeText={(text) => setFormData(prev => ({ ...prev, fullName: text }))}
          />
          
          <TextInput
            style={styles.input}
            placeholder="Student ID"
            value={formData.studentId}
            onChangeText={(text) => setFormData(prev => ({ ...prev, studentId: text }))}
          />
          
          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleJoin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Join Class</Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
};

// Password Change Component
export const PasswordChange: React.FC<{ userId: string }> = ({ userId }) => {
  const [passwords, setPasswords] = useState({
    current: '',
    new: '',
    confirm: '',
  });
  const [loading, setLoading] = useState(false);

  const handleChangePassword = async () => {
    const { current, new: newPassword, confirm } = passwords;
    
    if (!current || !newPassword || !confirm) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    if (newPassword !== confirm) {
      Alert.alert('Error', 'New passwords do not match');
      return;
    }

    if (newPassword.length < 8) {
      Alert.alert('Error', 'Password must be at least 8 characters');
      return;
    }

    setLoading(true);
    try {
      const result = await enhancedAuthService.changeStudentPassword(
        userId,
        current,
        newPassword
      );
      
      Alert.alert(
        result.success ? 'Success' : 'Error',
        result.message,
        [{ text: 'OK' }]
      );
      
      if (result.success) {
        setPasswords({ current: '', new: '', confirm: '' });
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to change password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Change Password</Text>
      <Text style={styles.subtitle}>Update your account password</Text>
      
      <TextInput
        style={styles.input}
        placeholder="Current Password"
        value={passwords.current}
        onChangeText={(text) => setPasswords(prev => ({ ...prev, current: text }))}
        secureTextEntry
      />
      
      <TextInput
        style={styles.input}
        placeholder="New Password"
        value={passwords.new}
        onChangeText={(text) => setPasswords(prev => ({ ...prev, new: text }))}
        secureTextEntry
      />
      
      <TextInput
        style={styles.input}
        placeholder="Confirm New Password"
        value={passwords.confirm}
        onChangeText={(text) => setPasswords(prev => ({ ...prev, confirm: text }))}
        secureTextEntry
      />
      
      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleChangePassword}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Change Password</Text>
        )}
      </TouchableOpacity>
    </View>
  );
};

// Type definitions for pending requests
interface PendingClassRepRequest {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  institutionEmail: string;
  department: string;
  cohort: string;
  studentId: string;
  submittedAt: Date;
}

export const AdminDashboard: React.FC = () => {
  const [pendingRequests, setPendingRequests] = useState<PendingClassRepRequest[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPendingRequests();
  }, []);

  const loadPendingRequests = async () => {
    try {
      const requests = await enhancedAuthService.getPendingClassRepRequests();
      setPendingRequests(requests);
    } catch (error) {
      console.error('Failed to load requests:', error);
    } finally {
      setLoading(false);
    }
  };

  const processRequest = async (requestId: string, action: 'approve' | 'reject') => {
    Alert.alert(
      `Confirm ${action}`,
      `Are you sure you want to ${action} this request?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: action,
          style: action === 'approve' ? 'default' : 'destructive',
          onPress: async () => {
            const result = await enhancedAuthService.processClassRepRequest(requestId, action);
            Alert.alert('Result', result.message);
            if (result.success) {
              loadPendingRequests();
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Loading pending requests...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>Super Admin Dashboard</Text>
      <Text style={styles.subtitle}>Pending Class Representative Requests</Text>
      
      {pendingRequests.length === 0 ? (
        <Text style={styles.emptyText}>No pending requests</Text>
      ) : (
        pendingRequests.map((request) => (
          <View key={request.id} style={styles.requestCard}>
            <Text style={styles.requestTitle}>{request.fullName}</Text>
            <Text style={styles.requestEmail}>{request.email}</Text>
            <Text style={styles.requestDetail}>Student ID: {request.studentId}</Text>
            <Text style={styles.requestDetail}>Department: {request.department}</Text>
            <Text style={styles.requestDetail}>Cohort: {request.cohort}</Text>
            <Text style={styles.requestDetail}>Institution: {request.institutionEmail}</Text>
            <Text style={styles.requestDate}>
              Submitted: {request.submittedAt.toLocaleDateString()}
            </Text>
            
            <View style={styles.requestActions}>
              <TouchableOpacity
                style={[styles.button, styles.approveButton]}
                onPress={() => processRequest(request.id, 'approve')}
              >
                <Text style={styles.buttonText}>Approve</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.button, styles.rejectButton]}
                onPress={() => processRequest(request.id, 'reject')}
              >
                <Text style={styles.buttonText}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    backgroundColor: '#f5f5f5',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
    color: '#333',
  },
  subtitle: {
    fontSize: 16,
    marginBottom: 24,
    textAlign: 'center',
    color: '#666',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    fontSize: 16,
    backgroundColor: '#fff',
  },
  textArea: {
    height: 100,
    textAlignVertical: 'top',
  },
  button: {
    backgroundColor: '#007AFF',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 16,
  },
  buttonDisabled: {
    backgroundColor: '#ccc',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  formSection: {
    marginTop: 24,
    padding: 20,
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
    color: '#333',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
  },
  emptyText: {
    textAlign: 'center',
    fontSize: 16,
    color: '#666',
    marginTop: 32,
  },
  requestCard: {
    backgroundColor: '#fff',
    padding: 16,
    marginBottom: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  requestTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
    color: '#333',
  },
  requestEmail: {
    fontSize: 16,
    color: '#007AFF',
    marginBottom: 8,
  },
  requestDetail: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  requestDate: {
    fontSize: 12,
    color: '#999',
    marginTop: 8,
    fontStyle: 'italic',
  },
  requestActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  approveButton: {
    backgroundColor: '#28a745',
    flex: 1,
    marginRight: 8,
  },
  rejectButton: {
    backgroundColor: '#dc3545',
    flex: 1,
    marginLeft: 8,
  },
});
