import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TextInput,
  FlatList,
  Pressable,
  Modal,
  Alert,
  TouchableOpacity,
  Image,
  Linking,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';



// Types based on your API
interface GroupMember {
  id: string;
  group: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  joinDate: string;
  status: string;
  role: string;
  createdBy: string;
  modifiedBy: string;
  createdOn: string;
  modifiedOn: string;
  mansoftTenantId: string;
}

interface Group {
  id: string;
  groupName: string;
  description: string;
  creationDate: string;
  createdBy: string;
  modifiedBy: string;
  createdOn: string;
  modifiedOn: string;
  mansoftTenantId: string;
  status: string;
  members: GroupMember[];
}

interface Document {
  id: string;
  group: Group;
  documentType: string;
  fileName: string;
  filePathUrl: string;
  uploadDate: string;
  uploadedBy: GroupMember;
  createdBy: string;
  modifiedBy: string;
  createdOn: string;
  modifiedOn: string;
  mansoftTenantId: string;
}

interface User {
  email: string;
  role: string;
  groupId?: string;
  firstName: string;
  lastName: string;
}

// API service
const documentAPI = {
  async fetchDocuments(userEmail: string): Promise<Document[]> {
    try {
      const response = await fetch(`${BASE_URL}/documents?userEmail=${encodeURIComponent(userEmail)}`);
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || 'Failed to fetch documents');
      }
      return await response.json();
    } catch (error) {
      console.error('Error fetching documents:', error);
      throw error;
    }
  },

  async deleteDocument(id: string, userEmail: string): Promise<void> {
    try {
      const response = await fetch(`${BASE_URL}/documents/${id}?userEmail=${encodeURIComponent(userEmail)}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || 'Failed to delete document');
      }
    } catch (error) {
      console.error('Error deleting document:', error);
      throw error;
    }
  },

  async uploadDocument(documentData: FormData, userEmail: string): Promise<Document> {
    try {
      const url = `${BASE_URL}/documents?userEmail=${encodeURIComponent(userEmail)}`;
      console.log('Uploading to:', url);
      
      const response = await fetch(url, {
        method: 'POST',
        body: documentData,
      });
      
      console.log('Response status:', response.status);
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error('Backend error:', errorText);
        throw new Error(`Upload failed: ${response.status} - ${errorText}`);
      }
      
      const result = await response.json();
      console.log('Upload successful:', result);
      return result;
      
    } catch (error) {
      console.error('Network error:', error);
      throw error;
    }
  },
};

export default function DocumentManagementScreen(): React.JSX.Element {
  const { width } = useWindowDimensions();   // add
  const isDesktop = width >= 768;            
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [showTooltip, setShowTooltip] = useState<{ [key: string]: string | null }>({});
  const [uploadModalVisible, setUploadModalVisible] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  // ✅ State for Delete Confirmation Modal
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteData, setDeleteData] = useState<{
    document: Document;
    documentId: string;
    documentName: string;
  } | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
     // ✅ In-app popup (replaces Alert.alert / window.alert)
  const [popup, setPopup] = useState<{
    title: string;
    message: string;
    buttons?: { text: string; onPress?: () => void; style?: string }[];
  } | null>(null);

  const showAlert = (
    title: string,
    message: string,
    buttons?: { text: string; onPress?: () => void; style?: string }[]
  ) => {
    setPopup({ title, message, buttons });
  };

  // Load user data and documents on component mount
  useEffect(() => {
    loadUserData();
  }, []);

  const loadUserData = async () => {
    try {
      const userEmail = await AsyncStorage.getItem('userEmail');
      const userRole = await AsyncStorage.getItem('userRole');
      const userGroupId = await AsyncStorage.getItem('userGroupId');
      const userFirstName = await AsyncStorage.getItem('userFirstName');
      const userLastName = await AsyncStorage.getItem('userLastName');

      if (userEmail && userRole && userFirstName && userLastName) {
        const user: User = {
          email: userEmail,
          role: userRole,
          groupId: userGroupId || undefined,
          firstName: userFirstName,
          lastName: userLastName,
        };
        setCurrentUser(user);
        await loadDocuments(user);
      } else {
        showAlert('Error', 'User data not found. Please login again.', [
          { text: 'OK', onPress: () => router.replace('/login') }
        ]);
      }
    } catch (error) {
      console.error('Error loading user data:', error);
      showAlert('Error', 'Failed to load user data');
    }
  };

  const loadDocuments = async (user: User) => {
    try {
      setLoading(true);
      console.log('📡 Fetching documents for:', user.email);
      const docs = await documentAPI.fetchDocuments(user.email);
      console.log('✅ Documents loaded:', docs.length);
      setDocuments(docs);
    } catch (error) {
      console.error('❌ Error loading documents:', error);
      showAlert('Error', 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  };

  // ✅ DELETE - Opens confirmation modal
  const handleDelete = (document: Document) => {
    if (!currentUser) {
      showAlert('Error', 'User not found');
      return;
    }

    console.log('🗑️ Delete document clicked:', { 
      id: document.id, 
      fileName: document.fileName,
    });
    
    setDeleteData({
      document: document,
      documentId: document.id,
      documentName: document.fileName,
    });
    setDeleteModalVisible(true);
  };

  // ✅ Perform the actual delete
  const performDelete = async () => {
    if (!deleteData || !currentUser) return;
    
    const { document, documentId, documentName } = deleteData;
    
    console.log('🚀 Starting delete process for document:', { documentId, documentName });
    
    try {
      setDeleteLoading(true);
      setLoading(true);
      
      const deleteUrl = `${BASE_URL}/documents/${documentId}?userEmail=${encodeURIComponent(currentUser.email)}`;
      console.log('📡 DELETE URL:', deleteUrl);
      
      const response = await fetch(deleteUrl, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
      });

      console.log('📥 Delete response status:', response.status);
      console.log('📥 Delete response ok:', response.ok);

      // ✅ Get response body
      let responseBody = null;
      let responseText = '';
      try {
        responseText = await response.text();
        console.log('📥 Response body (raw):', responseText || '(empty)');
        if (responseText) {
          try {
            responseBody = JSON.parse(responseText);
            console.log('📥 Response body (parsed):', JSON.stringify(responseBody, null, 2));
          } catch (parseError) {
            console.log('📥 Response is not valid JSON, using raw text');
            responseBody = responseText;
          }
        }
      } catch (bodyError) {
        console.error('❌ Could not read response body:', bodyError);
      }

      // ✅ Handle success
      if (response.ok || response.status === 200 || response.status === 204) {
        console.log('✅ Delete successful on server');
        
        // ✅ Remove from state
        setDocuments(prev => {
          const updated = prev.filter(doc => doc.id !== documentId);
          console.log(`📋 Documents before deletion: ${prev.length}`);
          console.log(`📋 Documents after deletion: ${updated.length} remaining`);
          return updated;
        });
        
        setDeleteModalVisible(false);
        setDeleteData(null);
        
        const successMessage = responseBody?.message || `Document "${documentName}" deleted successfully.`;
        showAlert('Success', successMessage);
      } else {
        console.error('❌ Delete failed with status:', response.status);
        let errorMessage = `Failed to delete document (Status: ${response.status})`;
        
        if (responseBody) {
          if (typeof responseBody === 'object' && responseBody.message) {
            errorMessage = responseBody.message;
          } else if (typeof responseBody === 'string') {
            errorMessage = responseBody;
          }
        }
        showAlert('Error', errorMessage);
      }
    } catch (error) {
      console.error('❌ Exception in delete document:', error);
      showAlert(
        'Error', 
        `Failed to delete document: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    } finally {
      setDeleteLoading(false);
      setLoading(false);
      console.log('🏁 Delete process completed');
    }
  };

  const openOrDownload = async (filePathUrl: string, download: boolean) => {
  const fileName = filePathUrl.split('/').pop() || 'document';
  const absoluteUrl = `${BASE_URL.replace('/api', '')}${filePathUrl}`;

  // Open the new tab right away so the browser doesn't block it
  const win = Platform.OS === 'web' && !download ? window.open('', '_blank') : null;

  try {
    const token = await AsyncStorage.getItem('token');
    const res = await fetch(absoluteUrl, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (!res.ok) {
      win?.close();
      showAlert('Cannot open file', `The server answered with status ${res.status}.`);
      return;
    }

    const blob = await res.blob();

    if (Platform.OS === 'web') {
      const blobUrl = URL.createObjectURL(blob);
      if (download) {
        const a = window.document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        a.click();
      } else if (win) {
        win.location.href = blobUrl;
      }
    } else {
      showAlert('Not supported yet', 'Opening files on the phone needs extra setup.');
    }
  } catch (e) {
    win?.close();
    showAlert('Error', 'Unable to open file. Check your connection and try again.');
  }
};

const handleDownload = (filePathUrl: string) => openOrDownload(filePathUrl, true);
const handleOpen = (filePathUrl: string) => openOrDownload(filePathUrl, false);

  const handleUploadFromDevice = async () => {
    if (!currentUser) {
      showAlert('Error', 'User not found');
      return;
    }

    try {
      setUploading(true);
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (res.assets && res.assets.length > 0) {
        const file = res.assets[0];
        
        const response = await fetch(file.uri);
        const blob = await response.blob();
        
        const formData = new FormData();
        formData.append('file', blob, file.name);
        
        const fileType = getFileType(file.name);
        const queryParams = new URLSearchParams();
        
        queryParams.append('userEmail', currentUser.email);
        
        if (file.name) {
          queryParams.append('fileName', file.name);
        }
        
        if (fileType) {
          queryParams.append('documentType', fileType);
        }

        const url = `${BASE_URL}/documents?${queryParams.toString()}`;

        console.log('Upload URL:', url);
        console.log('Using blob with file:', file.name);

        const uploadedDoc = await documentAPI.uploadDocument(formData, currentUser.email);
        
        setDocuments(prev => [uploadedDoc, ...prev]);
        showAlert('Success', `Document "${file.name}" uploaded successfully`);
      }
    } catch (err) {
      console.error('Upload error:', err);
      showAlert(
        'Upload Failed',
        typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: string }).message)
          : 'Could not upload document. Please try again.'
      );
    } finally {
      setUploading(false);
      setUploadModalVisible(false);
    }
  };

  const getFileType = (fileName: string): string => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    if (['pdf'].includes(ext || '')) return 'PDF';
    if (['doc', 'docx'].includes(ext || '')) return 'Word';
    if (['xls', 'xlsx'].includes(ext || '')) return 'Excel';
    if (['jpg', 'jpeg', 'png', 'gif'].includes(ext || '')) return 'Image';
    return 'Other';
  };

  const getFileMeta = (type: string) => {
  switch (type) {
    case 'PDF':
      return { icon: 'document-text', color: '#D32F2F', bg: '#FFEBEE' };
    case 'Word':
      return { icon: 'document', color: '#1976D2', bg: '#E3F2FD' };
    case 'Excel':
      return { icon: 'grid', color: '#2E7D32', bg: '#E8F5E9' };
    case 'Image':
      return { icon: 'image', color: '#7B1FA2', bg: '#F3E5F5' };
    default:
      return { icon: 'document-outline', color: '#616161', bg: '#F5F5F5' };
  }
};

  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleDateString();
  };

  const getUploaderName = (uploadedBy: GroupMember): string => {
    return `${uploadedBy.firstName} ${uploadedBy.lastName}`.trim() || 'Unknown User';
  };

  const userGroup = documents[0]?.group?.groupName || currentUser?.groupId;
  const availableGroups = ['All', userGroup].filter((g): g is string => typeof g === 'string' && !!g);

  const filteredDocs = documents
    .filter((doc) =>
      (selectedGroup === 'All' || doc.group.groupName === selectedGroup) &&
      doc.fileName.toLowerCase().includes(searchQuery.toLowerCase())
    )
    .sort((a, b) => {
      const ta = new Date(a.uploadDate || a.createdOn || 0).getTime();
      const tb = new Date(b.uploadDate || b.createdOn || 0).getTime();
      return (isNaN(tb) ? 0 : tb) - (isNaN(ta) ? 0 : ta);
    });

  const openUploadOption = (type: string) => {
    if (type === 'From Device') handleUploadFromDevice();
    else {
      setUploadModalVisible(false);
      showAlert('Coming Soon', `${type} upload will be implemented soon`);
    }
  };

  const canUserDeleteDocument = (document: Document): boolean => {
    if (!currentUser) return false;
    
    if (currentUser.role === 'SuperAdmin') {
      return true;
    }
    
    if (currentUser.role === 'GroupAdmin' && 
        currentUser.groupId && 
        document.group.id === currentUser.groupId) {
      return true;
    }
    
    return false;
  };

  // ✅ Render delete confirmation modal
  const renderDeleteModal = () => {
    if (!deleteModalVisible || !deleteData) return null;

    return (
      <Modal
        animationType="slide"
        transparent={true}
        visible={deleteModalVisible}
        onRequestClose={() => {
          setDeleteModalVisible(false);
          setDeleteData(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Ionicons name="warning-outline" size={50} color="#F44336" />
              <Text style={styles.modalTitle}>Delete Document</Text>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.modalText}>
                Are you sure you want to delete{' '}
                <Text style={styles.modalHighlight}>
                  "{deleteData.documentName}"
                </Text>
                ?
              </Text>
              <Text style={styles.modalWarning}>
                ⚠️ This action cannot be undone.
              </Text>
              
              <View style={styles.debugContainer}>
                <Text style={styles.debugTitle}>🔍 Document Info:</Text>
                <Text style={styles.debugText}>Document ID: {deleteData.documentId}</Text>
                <Text style={styles.debugText}>Name: {deleteData.documentName}</Text>
                <Text style={styles.debugText}>User: {currentUser?.email}</Text>
                <Text style={styles.debugText}>Role: {currentUser?.role}</Text>
              </View>
            </View>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalCancelButton]}
                onPress={() => {
                  console.log('❌ Delete cancelled by user');
                  setDeleteModalVisible(false);
                  setDeleteData(null);
                }}
                disabled={deleteLoading}
              >
                <Text style={styles.modalCancelButtonText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalButton, styles.modalDangerButton, deleteLoading && styles.buttonDisabled]}
                onPress={performDelete}
                disabled={deleteLoading}
              >
                {deleteLoading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={20} color="#fff" />
                    <Text style={styles.modalDangerButtonText}>Delete</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    );
  };

  const renderItem = ({ item }: { item: Document }) => {
  const meta = getFileMeta(item.documentType);
  const showGroup = currentUser?.role === 'SuperAdmin';

  return (
    <Pressable style={styles.docItem} onPress={() => handleOpen(item.filePathUrl)}>
      <View style={[styles.fileIcon, { backgroundColor: meta.bg }]}>
        <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={24} color={meta.color} />
      </View>

      <View style={styles.docInfo}>
        <Text style={styles.docName} numberOfLines={1}>{item.fileName}</Text>
        <Text style={styles.docMeta} numberOfLines={1}>
          {item.documentType} · {getUploaderName(item.uploadedBy)} · {formatDate(item.uploadDate)}
        </Text>
        {showGroup && <Text style={styles.groupTag}>{item.group.groupName}</Text>}
      </View>

      <View style={styles.iconGroup}>
        <Pressable
          style={styles.iconBtn}
          onPress={() => handleDownload(item.filePathUrl)}
          accessibilityLabel="Download"
        >
          <Ionicons name="download-outline" size={20} color="#2E7D32" />
        </Pressable>

        {canUserDeleteDocument(item) && (
          <Pressable
            style={[styles.iconBtn, styles.iconBtnDanger]}
            onPress={() => handleDelete(item)}
            accessibilityLabel="Delete"
          >
            <Ionicons name="trash-outline" size={20} color="#D32F2F" />
          </Pressable>
        )}
      </View>
    </Pressable>
  );
};

  if (!currentUser) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2E7D32" />
          <Text style={styles.loadingText}>Loading user data...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
            {/* Header: phone only, desktop header comes from the layout */}
      {!isDesktop && (
        <View style={styles.headerContainer}>
          <View style={styles.logoNameWrapper}>
            <Image source={require('../../../assets/images/logo.png')} style={styles.logo} />
            <View style={styles.textLogoContainer}>
              <Text style={styles.titleBlack}>MAN</Text>
              <Text style={styles.titleRed}>POWER</Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.userInfo}>
              {currentUser.firstName} {currentUser.lastName} ({currentUser.role})
            </Text>
            <TouchableOpacity onPress={() => {
              if (currentUser.role === 'SuperAdmin') {
                router.push('/(superadmin)/dashboard');
              } else if (currentUser.role === 'GroupAdmin') {
                router.push('/(groupadmin)/dashboard');
              } else {
                router.push('/(member)/dashboard');
              }
            }}>
              <Text style={styles.homeLink}>🏠 Home</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.container}>
        <View style={styles.titleRow}>
  <Text style={styles.title}>📁 Document Management</Text>

  {(currentUser.role === 'SuperAdmin' || currentUser.role === 'GroupAdmin') && (
    <Pressable
      style={[styles.uploadButton, uploading && styles.uploadButtonDisabled]}
      onPress={() => setUploadModalVisible(true)}
      disabled={uploading}
    >
      {uploading ? (
        <ActivityIndicator color="#fff" size="small" />
      ) : (
        <Text style={styles.uploadButtonText}>+ Upload</Text>
      )}
    </Pressable>
  )}
</View>
        <Text style={styles.subtitle}>
          {currentUser.role === 'GroupAdmin' 
            ? `Manage documents for your group: upload, view, download, and delete files.`
            : currentUser.role === 'SuperAdmin'
            ? 'Manage uploaded files across all groups: upload, view, filter, open, download, and delete.'
            : 'View and download documents from your group.'
          }
        </Text>

        <TextInput
          style={styles.searchBar}
          placeholder="Search documents..."
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        
        {(availableGroups.length > 1 || currentUser.role === 'SuperAdmin') && (
          <View style={styles.filterRow}>
            {availableGroups.map((group) => (
              <TouchableOpacity
                key={group}
                style={[
                  styles.filterButton,
                  selectedGroup === group && styles.filterButtonActive,
                ]}
                onPress={() => setSelectedGroup(group)}
              >
                <Text style={selectedGroup === group ? styles.filterTextActive : styles.filterText}>
                  {group}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#2E7D32" />
            <Text style={styles.loadingText}>Loading documents...</Text>
          </View>
        ) : (
          <FlatList
            data={filteredDocs}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={{ paddingBottom: 100 }}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>
                  {searchQuery 
                    ? 'No documents found matching your search' 
                    : 'No documents found in your group'
                  }
                </Text>
                <Text style={styles.emptySubtext}>
                  {currentUser.role !== 'Member' ? 'Upload your first document to get started' : 'No documents available yet'}
                </Text>
              </View>
            }
          />
        )}

        
      </View>

      {/* Upload Modal */}
      <Modal animationType="slide" transparent visible={uploadModalVisible}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {/* <Text style={styles.modalTitle}>Choose Upload Method</Text> */}

            {['From Device'].map((type) => (
              <TouchableOpacity
                key={type}
                style={styles.modalOption}
                onPress={() => openUploadOption(type)}
              >
                <Text style={styles.modalOptionText}>
                  {type === 'From Device' ? '📂' : type === 'From Cloud' ? '☁️' : '🔗'} {type}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity 
              style={styles.modalCancelButton}
              onPress={() => setUploadModalVisible(false)}
            >
              <Text style={styles.modalCancel}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Delete Confirmation Modal */}
      {renderDeleteModal()}
            {/* In-app alert modal (replaces Alert.alert) */}
      <Modal
        visible={!!popup}
        transparent
        animationType="fade"
        onRequestClose={() => setPopup(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Ionicons name="information-circle-outline" size={50} color="#2E7D32" />
              <Text style={styles.modalTitle}>{popup?.title}</Text>
            </View>

            <View style={styles.modalBody}>
              <Text style={styles.modalText}>{popup?.message}</Text>
            </View>

            <View style={styles.modalFooter}>
              {popup?.buttons && popup.buttons.length > 0 ? (
                popup.buttons.map((b, i) => (
                  <TouchableOpacity
                    key={i}
                    style={[
                      styles.modalButton,
                      b.style === 'cancel'
                        ? styles.modalCancelButton
                        : styles.modalDangerButton,
                    ]}
                    onPress={() => {
                      const cb = b.onPress;
                      setPopup(null);
                      if (cb) cb();
                    }}
                  >
                    <Text
                      style={
                        b.style === 'cancel'
                          ? styles.modalCancelButtonText
                          : styles.modalDangerButtonText
                      }
                    >
                      {b.text}
                    </Text>
                  </TouchableOpacity>
                ))
              ) : (
                <TouchableOpacity
                  style={[styles.modalButton, styles.modalDangerButton]}
                  onPress={() => setPopup(null)}
                >
                  <Text style={styles.modalDangerButtonText}>OK</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFF8E1',
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFE0B2',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#FFB74D',
  },
  logoNameWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    width: 40,
    height: 40,
    resizeMode: 'contain',
  },
  textLogoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleBlack: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
  },
  titleRed: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#D32F2F',
    marginLeft: 4,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  userInfo: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  homeLink: {
    fontSize: 14,
    color: '#D84315',
    fontWeight: '600',
  },
  container: {
  flex: 1,
  padding: 20,
  width: '100%',
  maxWidth: 1000,
  alignSelf: 'center',
},
  titleRow: {
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 10,
},
title: {
  fontSize: 22,
  fontWeight: 'bold',
  color: '#2E7D32',
  flex: 1,
},
  subtitle: {
    fontSize: 15,
    color: '#555',
    marginBottom: 20,
    lineHeight: 20,
  },
  searchBar: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 10,
    borderColor: '#ccc',
    borderWidth: 1,
    marginBottom: 10,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 15,
    flexWrap: 'wrap',
  },
  filterButton: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderColor: '#ccc',
    borderWidth: 1,
    backgroundColor: '#fff',
  },
  filterButtonActive: {
    backgroundColor: '#FFCC80',
    borderColor: '#FFA726',
  },
  filterText: {
    color: '#555',
    fontSize: 12,
  },
  filterTextActive: {
    color: '#D84315',
    fontWeight: 'bold',
  },
  docItem: {
  backgroundColor: '#fff',
  paddingVertical: 12,
  paddingHorizontal: 14,
  marginBottom: 8,
  borderRadius: 12,
  flexDirection: 'row',
  alignItems: 'center',
  borderWidth: 1,
  borderColor: '#F0E6D2',
  elevation: 1,
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.05,
  shadowRadius: 2,
},
fileIcon: {
  width: 44,
  height: 44,
  borderRadius: 10,
  alignItems: 'center',
  justifyContent: 'center',
  marginRight: 12,
},
docInfo: { flex: 1, minWidth: 0 },
groupTag: {
  fontSize: 10,
  color: '#2E7D32',
  backgroundColor: '#C8E6C9',
  paddingHorizontal: 6,
  paddingVertical: 2,
  borderRadius: 4,
  alignSelf: 'flex-start',
  marginTop: 4,
},
iconBtn: {
  width: 40,
  height: 40,
  borderRadius: 20,
  backgroundColor: '#E8F5E9',
  alignItems: 'center',
  justifyContent: 'center',
},
iconBtnDanger: { backgroundColor: '#FFEBEE' },
docName: { fontSize: 15, fontWeight: '600', color: '#222' },
  docGroup: {
    fontSize: 13,
    color: '#777',
    marginTop: 2,
  },
  docMeta: { fontSize: 12, color: '#888', marginTop: 3 },
  docType: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
    fontStyle: 'italic',
  },
  yourGroupBadge: {
    fontSize: 10,
    color: '#2E7D32',
    backgroundColor: '#C8E6C9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  iconGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 8 },
  docAction: {
    fontSize: 22,
    marginHorizontal: 5,
  },
  tooltip: {
    position: 'absolute',
    top: -20,
    backgroundColor: '#333',
    color: '#fff',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    fontSize: 11,
    zIndex: 999,
    left: -10,
  },
  uploadButton: {
  backgroundColor: '#2E7D32',
  paddingVertical: 8,
  paddingHorizontal: 16,
  borderRadius: 8,
  alignItems: 'center',
  justifyContent: 'center',
  marginLeft: 12,
},
  uploadButtonDisabled: {
    backgroundColor: '#81C784',
  },
  uploadButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  modalCard: {
    width: '80%',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
  },
  modalCardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    color: '#2E7D32',
  },
  modalOption: {
    backgroundColor: '#C8E6C9',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalOptionText: {
    fontSize: 16,
    color: '#333',
  },
  modalCancelButton: {
    marginTop: 10,
    padding: 8,
  },
  modalCancel: {
    color: '#D32F2F',
    fontSize: 14,
    fontWeight: '500',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    color: '#666',
  },
  emptyContainer: {
    alignItems: 'center',
    marginTop: 50,
    padding: 20,
  },
  emptyText: {
    textAlign: 'center',
    color: '#666',
    fontSize: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    textAlign: 'center',
    color: '#999',
    fontSize: 14,
  },
  // ✅ Delete Modal Styles
  modalContainer: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 24,
    width: '85%',
    maxWidth: 400,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 8,
  },
  modalBody: {
    marginBottom: 24,
  },
  modalText: {
    fontSize: 16,
    color: '#333',
    textAlign: 'center',
    lineHeight: 24,
  },
  modalHighlight: {
    fontWeight: 'bold',
    color: '#D32F2F',
  },
  modalWarning: {
    fontSize: 14,
    color: '#F44336',
    textAlign: 'center',
    marginTop: 12,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  modalCancelButtonText: {
    color: '#666',
    fontWeight: '600',
    fontSize: 16,
  },
  modalDangerButton: {
    backgroundColor: '#F44336',
  },
  modalDangerButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    marginLeft: 8,
  },
  debugContainer: {
    backgroundColor: '#f5f5f5',
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  debugTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#666',
    marginBottom: 4,
  },
  debugText: {
    fontSize: 11,
    color: '#888',
    fontFamily: Platform.OS === 'web' ? 'monospace' : 'Courier',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});