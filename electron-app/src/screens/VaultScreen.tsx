import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { r2FileUploadService } from '@/lib/r2-file-upload'
import { enhanceUploadWithAI } from '@/lib/ai-enhancement-service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'
import BaasService from '@/lib/baas-service'
import { vaultAIContext } from '@/lib/vault-ai-context.service'
import { extractDocumentContext, queryVaultAI } from '@/lib/vault-ai-service-streaming'

interface ResourceItem {
  id: string
  title: string
  description?: string
  category: 'NOTES' | 'CATS' | 'ASSIGNMENTS' | 'PAST_PAPERS' | 'REFERENCES' | 'OTHER'
  size: string
  uploadDate: string
  starred: boolean
  star_type?: 'everyone' | 'me'
  pinned: boolean
  pin_type?: 'everyone' | 'me'
  downloadUrl?: string
  uploaderName: string
  processingStatus?: string
  public_id?: string
  fileType?: string
  cached: boolean
  embeddingProgress?: number
}

interface VaultTabProps {
  unitId?: string
  readOnly?: boolean
}

const CATEGORY_CONFIG: Record<string, { label: string; icon: string }> = {
  NOTES: { label: 'Notes', icon: '📝' },
  CATS: { label: 'CATs', icon: '📋' },
  ASSIGNMENTS: { label: 'Assignments', icon: '📤' },
  PAST_PAPERS: { label: 'Past Papers', icon: '🕐' },
  REFERENCES: { label: 'References', icon: '📚' },
  OTHER: { label: 'Other', icon: '📁' },
}

const filterCategories = [
  { key: 'all', label: 'All', icon: '▦' },
  { key: 'NOTES', label: 'Notes', icon: '📝' },
  { key: 'CATS', label: 'CATs', icon: '📋' },
  { key: 'ASSIGNMENTS', label: 'Assignments', icon: '📤' },
  { key: 'PAST_PAPERS', label: 'Past Papers', icon: '🕐' },
  { key: 'REFERENCES', label: 'References', icon: '📚' },
]

const formatDate = (dateString: string) => {
  const date = new Date(dateString)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString()
}

export default function VaultScreen({ unitId, readOnly = false }: VaultTabProps) {
  const { user, isClassRep } = useWindowsAuth()
  const [resources, setResources] = useState<ResourceItem[]>([])
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [showStarredOnly, setShowStarredOnly] = useState(false)

  const [showAddModal, setShowAddModal] = useState(false)
  const [selectedFileName, setSelectedFileName] = useState('')
  const [selectedFileData, setSelectedFileData] = useState<File | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newCategory, setNewCategory] = useState<ResourceItem['category']>('NOTES')
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadStage, setUploadStage] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [showResourceMenu, setShowResourceMenu] = useState(false)
  const [selectedResource, setSelectedResource] = useState<ResourceItem | null>(null)

  const [showPdfViewer, setShowPdfViewer] = useState(false)
  const [pdfUrl, setPdfUrl] = useState('')
  const [pdfTitle, setPdfTitle] = useState('')
  const [previewDownloading, setPreviewDownloading] = useState(false)
  const [previewCache, setPreviewCache] = useState<Record<string, string>>({})
  const previewCacheRef = useRef<Record<string, string>>({})

  const [showAIChat, setShowAIChat] = useState(false)
  const [aiChatFileId, setAiChatFileId] = useState('')
  const [aiChatPdfUrl, setAiChatPdfUrl] = useState('')
  const [aiChatPdfTitle, setAiChatPdfTitle] = useState('')

  const [showEditModal, setShowEditModal] = useState(false)
  const [editDescription, setEditDescription] = useState('')

  useEffect(() => {
    previewCacheRef.current = previewCache
  }, [previewCache])

  useEffect(() => {
    return () => {
      Object.values(previewCacheRef.current).forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      })
    }
  }, [])

  const getTemporaryPreviewUrl = useCallback(async (remoteUrl: string) => {
    if (!remoteUrl) return ''
    const cached = previewCacheRef.current[remoteUrl]
    if (cached) return cached

    setPreviewDownloading(true)
    try {
      const response = await fetch(remoteUrl)
      if (!response.ok) throw new Error(`Preview download failed (${response.status})`)
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      previewCacheRef.current = { ...previewCacheRef.current, [remoteUrl]: objectUrl }
      setPreviewCache(previewCacheRef.current)
      return objectUrl
    } catch (error) {
      console.warn('[VaultScreen] Temporary preview download failed, using remote URL:', error)
      return remoteUrl
    } finally {
      setPreviewDownloading(false)
    }
  }, [])

  const fetchResources = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    try {
      const result = await r2FileUploadService.getUnitFiles(unitId || '', {
        page: 1,
        limit: 100,
        sortBy: 'created_at',
        sortOrder: 'desc',
      })
      if (!result.files || result.files.length === 0) {
        setResources([])
        return
      }
      const mapped: ResourceItem[] = result.files.map((f: any) => ({
        id: f.id,
        title: f.title,
        description: f.description || '',
        category: f.category as ResourceItem['category'],
        size: f.file_size ? `${(f.file_size / (1024 * 1024)).toFixed(1)} MB` : '0 KB',
        uploadDate: formatDate(f.created_at),
        starred: f.is_starred || false,
        cached: false,
        downloadUrl: f.file_url,
        uploaderName: f.users?.full_name || 'Class Rep',
        processingStatus: f.processing_status,
        public_id: f.public_id,
        pinned: f.is_pinned || false,
        fileType: f.file_type,
      }))
      setResources(mapped)
      await windowsStorage.saveData(`VAULT_${unitId}`, mapped)
    } catch (error) {
      console.error('[VaultScreen] Error fetching resources:', error)
      try {
        const fallbackResult = await BaasService.getUnitFiles(unitId || '')
        if (!fallbackResult.files || fallbackResult.files.length === 0) {
          setResources([])
          return
        }
        const mapped: ResourceItem[] = fallbackResult.files.map((f: any) => ({
          id: f.id,
          title: f.title,
          description: f.description || '',
          category: f.category as ResourceItem['category'],
          size: f.file_size ? `${(f.file_size / (1024 * 1024)).toFixed(1)} MB` : '0 KB',
          uploadDate: formatDate(f.created_at),
          starred: f.is_starred || false,
          cached: false,
          downloadUrl: f.file_url,
          uploaderName: f.uploader?.full_name || 'Class Rep',
          processingStatus: f.processing_status,
          public_id: f.public_id,
          fileType: f.file_type,
          pinned: f.is_pinned || false,
        }))
        setResources(mapped)
        await windowsStorage.saveData(`VAULT_${unitId}`, mapped)
      } catch (fallbackError) {
        console.error('[VaultScreen] Fallback also failed:', fallbackError)
      }
    } finally {
      setLoading(false)
    }
  }, [unitId, user?.id])

  useEffect(() => {
    const load = async () => {
      try {
        const cached = await windowsStorage.getData<ResourceItem[]>(`VAULT_${unitId}`)
        if (cached && cached.length > 0) {
          setResources(cached)
          setLoading(false)
        }
      } catch (err) {
        console.error('[VaultScreen] Cache load error:', err)
      }
    }
    if (unitId) {
      load()
      fetchResources()
    }
    let subscription: any = { unsubscribe: () => {} }
    try {
      subscription = BaasService.subscribeToFiles(unitId || '', () => {
        fetchResources(true)
      })
    } catch (e) {
      console.warn('[VaultScreen] Subscription failed:', e)
    }

    const embeddingPollInterval = setInterval(async () => {
      try {
        const ids = resources.map(r => r.id).filter(Boolean)
        if (ids.length === 0) return
        const { data: embeddingJobs } = await supabase
          .from('embedding_jobs')
          .select('id, file_id, status, total_chunks, processed_chunks')
          .in('file_id', ids)
          .neq('status', 'completed')
        if (embeddingJobs && embeddingJobs.length > 0) {
          setResources(prev => prev.map(resource => {
            const job = embeddingJobs.find(j => j.file_id === resource.id)
            if (job && job.total_chunks > 0) {
              const progress = Math.round((job.processed_chunks / job.total_chunks) * 100)
              return { ...resource, embeddingProgress: progress }
            }
            return resource
          }))
        } else {
          setResources(prev => prev.map(resource => {
            if (resource.embeddingProgress !== undefined && resource.embeddingProgress < 100) {
              return { ...resource, embeddingProgress: 100 }
            }
            return resource
          }))
        }
      } catch (err) {
        // Silently fail
      }
    }, 10000)

    return () => {
      subscription.unsubscribe()
      clearInterval(embeddingPollInterval)
    }
  }, [unitId, fetchResources])

  useEffect(() => {
    if (user) {
      vaultAIContext.initialize(user.id)
    }
  }, [user])

  useEffect(() => {
    if (user && resources.length > 0) {
      vaultAIContext.updateContext(resources)
    }
  }, [resources, user])

  const filteredResources = useMemo(() => {
    return resources.filter((resource) => {
      const matchesSearch =
        resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        resource.description?.toLowerCase().includes(searchQuery.toLowerCase())
      const matchesCategory =
        selectedCategory === 'all' || resource.category === selectedCategory
      const matchesStarred = !showStarredOnly || resource.starred
      return matchesSearch && matchesCategory && matchesStarred
    })
  }, [resources, searchQuery, selectedCategory, showStarredOnly])

  const stats = useMemo(() => ({
    total: resources.length,
    starred: resources.filter(r => r.starred).length,
    cached: resources.filter(r => r.cached).length,
  }), [resources])

  const handlePickFile = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setSelectedFileData(file)
      setSelectedFileName(file.name)
      if (!newTitle) setNewTitle(file.name.split('.')[0])
    }
  }

  const selfContainedFastUpload = async (
    file: File,
    options: {
      unitId: string
      fileName: string
      fileType?: string
      fileSize?: number
    },
    onProgress?: (progress: number) => void,
  ) => {
    try {
      onProgress?.(10)
      onProgress?.(30)

      const uploadResult = await r2FileUploadService.uploadFile(file as any, {
        unitId: options.unitId,
        fileName: options.fileName,
        contentType: options.fileType || 'application/octet-stream',
        description: newDescription,
        category: newCategory as any,
        tags: [],
      })

      onProgress?.(70)

      let downloadUrl = uploadResult.publicUrl || uploadResult.fileUrl
      try {
        const downloadResult = await r2FileUploadService.getDownloadUrl(uploadResult.fileId)
        downloadUrl = downloadResult.downloadUrl
      } catch (urlError) {
        console.warn('[VaultScreen] Failed to get presigned URL:', urlError)
      }

      enhanceUploadWithAI(
        {
          fileId: uploadResult.fileId,
          fileName: options.fileName,
          fileUrl: uploadResult.publicUrl || uploadResult.fileUrl,
          unitId: options.unitId,
          mimeType: options.fileType || 'application/pdf',
        },
        (progress, stage) => {
          console.log(`[AI Enhancement] ${stage}: ${progress}%`)
        }
      ).then((result) => {
        if (result.aiProcessing) {
          console.log('[VaultScreen] AI processing started')
        }
      }).catch((error) => {
        console.warn('[VaultScreen] AI enhancement failed:', error)
      })

      fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/process-embeddings`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`,
            'apikey': process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            fileId: uploadResult.fileId,
            fileName: options.fileName,
            fileUrl: uploadResult.publicUrl || uploadResult.fileUrl,
            unitId: options.unitId,
            text: newDescription || '',
          }),
        },
      ).then(r => r.json()).then(data => {
        console.log('[VaultScreen] Embedding response:', data)
      }).catch(err => {
        console.error('[VaultScreen] Embedding trigger failed:', err)
      })

      try {
        await r2FileUploadService.updateFileMetadata(uploadResult.fileId, {
          title: options.fileName,
          description: newDescription || '',
          category: newCategory as any,
          tags: [],
        })
      } catch (updateError) {
        console.error('[VaultScreen] Metadata update failed:', updateError)
      }

      const { data: unitData } = await supabase
        .from('units')
        .select('class_id')
        .eq('id', options.unitId)
        .single()

      if (unitData?.class_id) {
        const { sendDocumentUploadNotification } = await import('@/lib/notification-service')
        sendDocumentUploadNotification(
          unitData.class_id,
          options.unitId,
          options.fileName,
          user?.user_metadata?.full_name || user?.email || 'A user',
        ).catch((error: Error) => {
          console.error('[VaultScreen] Notification error:', error)
        })
      }

      setResources((prev) => {
        const newResources = [
          {
            id: uploadResult.fileId,
            title: options.fileName,
            description: newDescription || '',
            category: newCategory,
            size: `${((options.fileSize || 0) / (1024 * 1024)).toFixed(1)} MB`,
            uploadDate: 'Today',
            starred: false,
            star_type: 'everyone' as 'everyone' | 'me',
            pinned: false,
            pin_type: 'everyone' as 'everyone' | 'me',
            cached: false,
            downloadUrl: downloadUrl || uploadResult.publicUrl || uploadResult.fileUrl,
            uploaderName: 'You',
            public_id: uploadResult.key,
            processingStatus: undefined,
            fileType: options.fileType,
          },
          ...prev,
        ]
        windowsStorage.saveData(`VAULT_${options.unitId}`, newResources)
        return newResources
      })

      onProgress?.(100)
      return { path: uploadResult.key, publicUrl: uploadResult.publicUrl || uploadResult.fileUrl, error: undefined }
    } catch (err) {
      console.error('[VaultScreen] Fast upload failed:', err)
      return { path: '', publicUrl: '', error: err instanceof Error ? err.message : 'Upload failed' }
    }
  }

  const handleAddResource = async () => {
    if (!selectedFileData) {
      alert('Please select a file first')
      return
    }
    if (!newTitle.trim()) {
      alert('Please provide a title')
      return
    }

    try {
      const { data: unitData, error: unitError } = await supabase
        .from('units')
        .select('class_id')
        .eq('id', unitId)
        .single()
      if (unitError || !unitData?.class_id) {
        alert('Unit not found or not associated with a class.')
        return
      }
      const { data: enrollmentData } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', user!.id)
        .eq('class_id', unitData.class_id)
        .eq('is_active', true)
        .maybeSingle()
      if (!enrollmentData && !isClassRep) {
        alert('You are not enrolled in this class.')
        return
      }
    } catch (error) {
      console.error('[VaultScreen] Enrollment check failed:', error)
      alert('Failed to verify enrollment.')
      return
    }

    setIsUploading(true)
    setUploadProgress(0)
    try {
      const uploadResult = await selfContainedFastUpload(
        selectedFileData,
        {
          unitId: unitId || '',
          fileName: newTitle.trim() || selectedFileData.name,
          fileType: selectedFileData.type || 'application/pdf',
          fileSize: selectedFileData.size,
        },
        (progress) => {
          setUploadProgress(progress)
          if (progress < 90) {
            setUploadStage('Uploading file...')
          } else {
            setUploadStage('Processing with AI...')
          }
        },
      )
      if (uploadResult.error) throw new Error(uploadResult.error)
      setIsUploading(false)
      setUploadProgress(100)
      setShowAddModal(false)
      setNewTitle('')
      setNewDescription('')
      setSelectedFileData(null)
      setSelectedFileName('')
      alert('Resource uploaded successfully!')
    } catch (error) {
      if (selectedFileData) {
        try {
          await r2FileUploadService.uploadFile(selectedFileData as any, {
            unitId: unitId || '',
            fileName: newTitle.trim() || selectedFileData.name,
            contentType: selectedFileData.type || 'application/pdf',
            description: newDescription,
            category: newCategory as any,
            tags: [],
          })
          setIsUploading(false)
          setUploadProgress(100)
          setShowAddModal(false)
          setNewTitle('')
          setNewDescription('')
          setSelectedFileData(null)
          setSelectedFileName('')
          alert('Resource uploaded successfully! (fallback method)')
          fetchResources(true)
        } catch (fallbackError) {
          console.error('[VaultScreen] Fallback also failed:', fallbackError)
          setIsUploading(false)
          setUploadProgress(0)
          alert('Upload failed. Please try again.')
        }
      }
    } finally {
      setIsUploading(false)
    }
  }

  const handleDeleteResource = (resource: ResourceItem) => {
    if (!window.confirm(`Delete "${resource.title}"? This cannot be undone.`)) return
    ;(async () => {
      try {
        if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
          throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY is required')
        }
        const { createClient } = await import('@supabase/supabase-js')
        const serviceRoleClient = createClient(
          process.env.EXPO_PUBLIC_SUPABASE_URL!,
          process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
        )
        const { error: dbError } = await serviceRoleClient
          .from('files')
          .delete()
          .eq('id', resource.id)
        if (dbError) throw dbError
        const { error: storageError } = await serviceRoleClient.storage
          .from('files')
          .remove([resource.public_id || ''])
        if (storageError) console.warn('[VaultScreen] Storage file not found')
        setResources((prev) => prev.filter(r => r.id !== resource.id))
        const newResources = resources.filter(r => r.id !== resource.id)
        windowsStorage.saveData(`VAULT_${unitId}`, newResources)
      } catch (error) {
        console.error('[VaultScreen] Delete error:', error)
        alert('Could not delete this resource.')
      }
    })()
  }

  const handleEditDescription = (resource: ResourceItem) => {
    setSelectedResource(resource)
    setEditDescription(resource.description || '')
    setShowEditModal(true)
  }

  const handleSaveDescription = async () => {
    if (!selectedResource) return
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY is required')
      }
      const { createClient } = await import('@supabase/supabase-js')
      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
      )
      const { error } = await serviceRoleClient
        .from('files')
        .update({ description: editDescription })
        .eq('id', selectedResource.id)
      if (error) throw error
      setResources((prev) =>
        prev.map(r => r.id === selectedResource.id ? { ...r, description: editDescription } : r)
      )
      const newResources = resources.map(r =>
        r.id === selectedResource.id ? { ...r, description: editDescription } : r
      )
      windowsStorage.saveData(`VAULT_${unitId}`, newResources)
      setShowEditModal(false)
      setSelectedResource(null)
    } catch (error) {
      console.error('[VaultScreen] Edit description error:', error)
      alert('Could not update description.')
    }
  }

  const handleOpenFile = async (resource: ResourceItem) => {
    if (!resource.downloadUrl && !resource.id) {
      alert('File URL is not available.')
      return
    }
    let urlToOpen = resource.downloadUrl || ''
    if (resource.id) {
      try {
        const downloadResult = await r2FileUploadService.getDownloadUrl(resource.id)
        if (downloadResult.downloadUrl) {
          urlToOpen = downloadResult.downloadUrl
        }
      } catch (error) {
        console.warn('[VaultScreen] Failed to get fresh URL:', error)
      }
    }
    if (!urlToOpen) {
      alert('Could not get file URL.')
      return
    }
    const isPdf =
      resource.fileType === 'application/pdf' ||
      resource.title.toLowerCase().endsWith('.pdf') ||
      urlToOpen.toLowerCase().includes('.pdf')
    if (isPdf) {
      const previewUrl = await getTemporaryPreviewUrl(urlToOpen)
      setPdfUrl(previewUrl)
      setPdfTitle(resource.title)
      setShowPdfViewer(true)
    } else {
      window.open(urlToOpen, '_blank')
    }
  }

  const handleStarResource = async (resource: ResourceItem, forMeOnly: boolean) => {
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY is required')
      }
      const { createClient } = await import('@supabase/supabase-js')
      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
      )
      let updateData: any = { star_type: forMeOnly ? 'me' : 'everyone' }
      try {
        const { error } = await serviceRoleClient
          .from('files')
          .update({ is_starred: !resource.starred, ...updateData })
          .eq('id', resource.id)
        if (error) throw error
      } catch (updateError: any) {
        if (updateError.message?.includes('star_type')) {
          const { error } = await serviceRoleClient
            .from('files')
            .update({ is_starred: !resource.starred })
            .eq('id', resource.id)
          if (error) throw error
        } else {
          throw updateError
        }
      }
      setResources((prev) =>
        prev.map(r =>
          r.id === resource.id
            ? { ...r, starred: !resource.starred, star_type: forMeOnly ? 'me' : 'everyone' }
            : r
        )
      )
      const newResources = resources.map(r =>
        r.id === resource.id
          ? { ...r, starred: !resource.starred, star_type: forMeOnly ? 'me' : 'everyone' }
          : r
      )
      windowsStorage.saveData(`VAULT_${unitId}`, newResources)
    } catch (error) {
      console.error('[VaultScreen] Star error:', error)
      alert('Could not star this resource.')
    }
  }

  const handlePinResource = async (resource: ResourceItem, forMeOnly: boolean) => {
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY is required')
      }
      const { createClient } = await import('@supabase/supabase-js')
      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
      )
      try {
        const { error } = await serviceRoleClient
          .from('files')
          .update({ is_pinned: !resource.pinned, pin_type: forMeOnly ? 'me' : 'everyone' })
          .eq('id', resource.id)
        if (error) throw error
      } catch (updateError: any) {
        if (updateError.message?.includes('pin_type')) {
          const { error } = await serviceRoleClient
            .from('files')
            .update({ is_pinned: !resource.pinned })
            .eq('id', resource.id)
          if (error) throw error
        } else {
          throw updateError
        }
      }
      setResources((prev) =>
        prev.map(r =>
          r.id === resource.id
            ? { ...r, pinned: !resource.pinned, pin_type: forMeOnly ? 'me' : 'everyone' }
            : r
        )
      )
      const newResources = resources.map(r =>
        r.id === resource.id
          ? { ...r, pinned: !resource.pinned, pin_type: forMeOnly ? 'me' : 'everyone' }
          : r
      )
      windowsStorage.saveData(`VAULT_${unitId}`, newResources)
    } catch (error) {
      console.error('[VaultScreen] Pin error:', error)
      alert('Could not pin this resource.')
    }
  }

  const handleShareResource = async (resource: ResourceItem) => {
    if (!resource.downloadUrl) {
      alert('File URL is not available.')
      return
    }
    try {
      await navigator.clipboard.writeText(resource.downloadUrl)
      alert('Link copied to clipboard!')
    } catch (error) {
      console.error('Share error:', error)
    }
  }

  const handleResourceMenu = (resource: ResourceItem) => {
    setSelectedResource(resource)
    setShowResourceMenu(true)
  }

  const renderResource = (resource: ResourceItem) => {
    const catConfig = CATEGORY_CONFIG[resource.category] || CATEGORY_CONFIG.OTHER
    const hasPendingStatus = resource.processingStatus && resource.processingStatus !== 'completed'

    return (
      <div key={resource.id} style={s.resourceCard}>
        <div
          style={s.messageBubble}
          onClick={() => handleOpenFile(resource)}
          className="vault-bubble"
        >
          {/* Header: Uploader and timestamp */}
          <div style={s.bubbleHeader}>
            <span style={s.bubbleIcon}>{catConfig.icon}</span>
            <span style={s.uploaderName}>{resource.uploaderName}</span>
            <span style={s.metaDot} />
            <span style={s.metaText}>{resource.uploadDate}</span>
          </div>

          {/* Content: Title and description */}
          <div style={s.bubbleContent}>
            <div style={s.resourceTitle}>{resource.title}</div>
            {!!resource.description && (
              <div style={s.resourceDescription}>{resource.description}</div>
            )}
          </div>

          {/* Processing status */}
          {hasPendingStatus && (
            <div style={s.statusRow}>
              <span style={{ fontSize: 10, color: '#a3a300', fontWeight: 600 }}>⏳ {resource.processingStatus}</span>
            </div>
          )}

          {/* Embedding progress */}
          {resource.embeddingProgress !== undefined && resource.embeddingProgress < 100 && (
            <div style={{ marginBottom: 8 }}>
              <div style={s.aiStatusRow}>
                <span style={s.aiStatusLabel}>🧠 AI Processing</span>
                <span style={s.aiStatusPercent}>{resource.embeddingProgress}%</span>
              </div>
              <div style={s.progressTrack}>
                <div style={{ ...s.progressFill, width: `${resource.embeddingProgress}%` }} />
              </div>
            </div>
          )}

          {/* AI Ready */}
          {resource.embeddingProgress === 100 && (
            <div style={s.statusRow}>
              <span style={s.aiReadyLabel}>🧠 AI Ready</span>
            </div>
          )}

          {/* Bottom action bar */}
          <div style={s.actionBar}>
            <div style={s.categoryBadge}>
              <span style={{ fontSize: 9 }}>{catConfig.icon}</span>
              <span style={s.categoryBadgeText}>{catConfig.label}</span>
            </div>
            <div style={s.cardMetaGroup}>
              <span style={s.metaText}>📄 {resource.size}</span>
            </div>
          </div>
        </div>

        {/* Action buttons below bubble */}
        <div style={s.actionButtonsRow}>
          <button style={s.actionBtnEdit} onClick={(e) => { e.stopPropagation(); handleEditDescription(resource) }}>
            <span style={s.actionBtnIcon}>✏️</span>
            <span style={s.actionBtnText}>Edit</span>
          </button>
          <button style={s.actionBtnStar} onClick={(e) => { e.stopPropagation(); handleStarResource(resource, false) }}>
            <span style={{ fontSize: 12 }}>{resource.starred ? '⭐' : '☆'}</span>
            <span style={{ ...s.actionBtnText, color: resource.starred ? '#f59e0b' : '#9ca3af' }}>
              {resource.starred ? 'Starred' : 'Star'}
            </span>
          </button>
          <button style={s.actionBtnStar} onClick={(e) => { e.stopPropagation(); handleResourceMenu(resource) }}>
            <span style={s.actionBtnIcon}>⋯</span>
            <span style={s.actionBtnText}>More</span>
          </button>
          {isClassRep && !readOnly && (
            <button style={s.actionBtnDelete} onClick={(e) => { e.stopPropagation(); handleDeleteResource(resource) }}>
              <span style={s.actionBtnIcon}>🗑️</span>
              <span style={{ ...s.actionBtnText, color: '#ef4444' }}>Delete</span>
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div style={s.container}>
      <div style={s.gradient}>
        {/* Search bar */}
        <div style={s.searchWrapper}>
          <span style={{ fontSize: 16, color: '#4b5563' }}>🔍</span>
          <input
            style={s.searchInput}
            placeholder="Search resources..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
          {searchQuery.length > 0 && (
            <button style={s.clearBtn} onClick={() => setSearchQuery('')}>✕</button>
          )}
        </div>

        {/* Filter chips */}
        <div style={s.filterScroll}>
          <div style={s.filterRow}>
            {filterCategories.map((cat) => (
              <button
                key={cat.key}
                style={{
                  ...s.filterChip,
                  ...(selectedCategory === cat.key ? s.filterChipActive : {}),
                }}
                onClick={() => setSelectedCategory(cat.key)}
              >
                <span style={{ fontSize: 12, color: selectedCategory === cat.key ? '#10b981' : '#4b5563' }}>
                  {cat.icon}
                </span>
                <span style={{
                  ...s.filterChipText,
                  ...(selectedCategory === cat.key ? s.filterChipTextActive : {}),
                }}>
                  {cat.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Stats row */}
        <div style={s.statsRow}>
          <div style={s.statCard}>
            <div style={s.statIconWrapper}>
              <span style={{ fontSize: 14, color: '#10b981' }}>📄</span>
            </div>
            <div style={s.statNumber}>{stats.total}</div>
            <div style={s.statLabel}>Files</div>
          </div>
          <div style={s.statCard}>
            <div style={s.statIconWrapper}>
              <span style={{ fontSize: 14, color: '#10b981' }}>⭐</span>
            </div>
            <div style={s.statNumber}>{stats.starred}</div>
            <div style={s.statLabel}>Starred</div>
          </div>
          <div style={s.statCard}>
            <div style={s.statIconWrapper}>
              <span style={{ fontSize: 14, color: '#10b981' }}>⬇️</span>
            </div>
            <div style={s.statNumber}>{stats.cached}</div>
            <div style={s.statLabel}>Cached</div>
          </div>
        </div>

        {/* Starred toggle */}
        <button
          style={{
            ...s.starredToggle,
            ...(showStarredOnly ? s.starredToggleActive : {}),
          }}
          onClick={() => setShowStarredOnly(!showStarredOnly)}
        >
          <span style={{ fontSize: 12, color: showStarredOnly ? '#f87171' : '#6b7280' }}>
            {showStarredOnly ? '⭐' : '☆'}
          </span>
          <span style={{
            ...s.starredToggleText,
            ...(showStarredOnly ? s.starredToggleTextActive : {}),
          }}>
            {showStarredOnly ? 'Showing Starred' : 'Show Starred Only'}
          </span>
        </button>

        {/* Section header */}
        {filteredResources.length > 0 && (
          <div style={s.sectionHeader}>
            <div style={s.sectionHeaderLine} />
            <span style={s.sectionHeaderText}>
              {filteredResources.length} {filteredResources.length === 1 ? 'resource' : 'resources'}
            </span>
            <div style={s.sectionHeaderLine} />
          </div>
        )}

        {/* Resource list */}
        <div style={s.resourceList}>
          {loading ? (
            <div style={s.loadingContainer}>
              <div className="spinner spinner-lg" />
              <span style={s.loadingText}>Loading resources…</span>
            </div>
          ) : filteredResources.length === 0 ? (
            <div style={s.emptyState}>
              <div style={s.emptyIconWrapper}>
                <span style={{ fontSize: 32, color: '#1c2e27' }}>
                  {searchQuery ? '🔍' : '📥'}
                </span>
              </div>
              <div style={s.emptyTitle}>
                {searchQuery ? 'No results found' : 'No resources yet'}
              </div>
              <div style={s.emptyText}>
                {searchQuery
                  ? `Nothing matched "${searchQuery}". Try a different search term.`
                  : 'Resources uploaded by the class rep will appear here.'}
              </div>
            </div>
          ) : (
            filteredResources.map(renderResource)
          )}
        </div>
      </div>

      {/* FAB */}
      {isClassRep && !readOnly && (
        <button
          style={s.fab}
          onClick={() => setShowAddModal(true)}
        >
          <span style={{ fontSize: 18, color: '#fff', fontWeight: 300 }}>+</span>
          <span style={s.fabText}>Upload</span>
        </button>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.pptx,.txt"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* ── Add Resource Modal ─────────────────────────────────────────────── */}
      {showAddModal && (
        <div style={s.modalOverlay} onClick={() => !isUploading && setShowAddModal(false)}>
          <div style={s.addModalContent} onClick={e => e.stopPropagation()}>
            <div style={s.modalHandle} />

            <div style={s.modalTitleRow}>
              <div style={s.modalTitleIcon}>
                <span style={{ fontSize: 20, color: '#10b981' }}>+</span>
              </div>
              <span style={s.modalTitle}>Upload Resource</span>
            </div>

            {/* File picker */}
            <div
              style={{
                ...s.filePicker,
                ...(selectedFileData ? s.filePickerActive : {}),
              }}
              onClick={handlePickFile}
            >
              <span style={{ fontSize: 32, color: selectedFileData ? '#10b981' : '#6b7280' }}>
                {selectedFileData ? '✅' : '📄+'}
              </span>
              <span style={{
                ...s.filePickerText,
                ...(selectedFileData ? s.filePickerName : {}),
              }}>
                {selectedFileData ? selectedFileName : 'Tap to select file'}
              </span>
              <span style={s.filePickerHint}>PDF, Word, PowerPoint, Text files</span>
            </div>

            {/* Title input */}
            <div style={s.inputWrapper}>
              <span style={{ fontSize: 16, color: '#6b7280' }}>T</span>
              <input
                style={s.input}
                placeholder="Resource title"
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                maxLength={100}
              />
            </div>

            {/* Description textarea */}
            <div style={{ ...s.inputWrapper, ...s.textAreaWrapper }}>
              <span style={{ fontSize: 16, color: '#6b7280' }}>≡</span>
              <textarea
                style={{ ...s.input, ...s.textArea }}
                placeholder="Description (optional)"
                value={newDescription}
                onChange={e => setNewDescription(e.target.value)}
                maxLength={500}
              />
            </div>

            {/* Category picker */}
            <div style={s.fieldLabel}>Category</div>
            <div style={s.categoryGrid}>
              {Object.entries(CATEGORY_CONFIG).map(([key, config]) => (
                <button
                  key={key}
                  style={{
                    ...s.catChip,
                    ...(newCategory === key ? s.catChipActive : {}),
                  }}
                  onClick={() => setNewCategory(key as ResourceItem['category'])}
                >
                  <span style={{ fontSize: 12, color: newCategory === key ? '#10b981' : '#6b7280' }}>
                    {config.icon}
                  </span>
                  <span style={{
                    ...s.catChipText,
                    ...(newCategory === key ? s.catChipTextActive : {}),
                  }}>
                    {config.label}
                  </span>
                </button>
              ))}
            </div>

            {/* Upload progress */}
            {isUploading && (
              <div style={s.progressContainer}>
                <div style={s.progressHeader}>
                  <span style={s.progressLabel}>{uploadStage || 'Uploading...'}</span>
                  <span style={s.progressPercent}>{uploadProgress}%</span>
                </div>
                <div style={s.progressTrack}>
                  <div style={{ ...s.progressFill, width: `${uploadProgress}%` }} />
                </div>
                {uploadProgress >= 90 && (
                  <span style={{ ...s.filePickerHint, textAlign: 'center', marginTop: 4, display: 'block' }}>
                    🤖 AI is processing your document for smart search
                  </span>
                )}
              </div>
            )}

            {/* Modal actions */}
            <div style={s.modalActions}>
              <button
                style={s.cancelBtn}
                onClick={() => {
                  setShowAddModal(false)
                  setNewTitle('')
                  setNewDescription('')
                  setSelectedFileData(null)
                  setSelectedFileName('')
                  setUploadProgress(0)
                  setUploadStage('')
                }}
                disabled={isUploading}
              >
                <span style={{ fontSize: 16, color: '#6b7280' }}>✕</span>
                <span style={s.cancelBtnText}>Cancel</span>
              </button>
              <button
                style={s.submitBtn}
                onClick={handleAddResource}
                disabled={!newTitle.trim() || !selectedFileData || isUploading}
              >
                <span style={{ fontSize: 16, color: '#fff' }}>↑</span>
                <span style={s.submitBtnText}>Upload</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit Description Modal ─────────────────────────────────────────── */}
      {showEditModal && (
        <div style={s.modalOverlay} onClick={() => setShowEditModal(false)}>
          <div style={s.modalContent} onClick={e => e.stopPropagation()}>
            <div style={s.modalTitle}>Edit Description</div>
            <textarea
              style={{
                ...s.input,
                ...s.textArea,
                width: '100%',
                marginBottom: 16,
                boxSizing: 'border-box',
              }}
              value={editDescription}
              onChange={e => setEditDescription(e.target.value)}
              placeholder="Update description..."
              maxLength={500}
            />
            <div style={s.modalActions}>
              <button style={s.cancelBtn} onClick={() => setShowEditModal(false)}>
                <span style={s.cancelBtnText}>Cancel</span>
              </button>
              <button style={s.submitBtn} onClick={handleSaveDescription}>
                <span style={s.submitBtnText}>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Resource Menu Modal ────────────────────────────────────────────── */}
      {showResourceMenu && selectedResource && (
        <div style={s.menuOverlay} onClick={() => setShowResourceMenu(false)}>
          <div style={s.menuContainer} onClick={e => e.stopPropagation()}>
            <div style={s.menuHeader}>
              <span style={s.menuTitle}>Resource Options</span>
              <button style={s.menuCloseBtn} onClick={() => setShowResourceMenu(false)}>✕</button>
            </div>
            <div style={s.menuContent}>
              <button style={s.menuItem} onClick={() => { handleStarResource(selectedResource, false); setShowResourceMenu(false) }}>
                <span style={{ fontSize: 20, color: '#f59e0b' }}>⭐</span>
                <span style={s.menuItemText}>Star for Everyone</span>
              </button>
              <button style={s.menuItem} onClick={() => { handleStarResource(selectedResource, true); setShowResourceMenu(false) }}>
                <span style={{ fontSize: 20, color: '#f59e0b' }}>⭐</span>
                <span style={s.menuItemText}>Star for Me Only</span>
              </button>
              <button style={s.menuItem} onClick={() => { handlePinResource(selectedResource, false); setShowResourceMenu(false) }}>
                <span style={{ fontSize: 20, color: '#10b981' }}>📌</span>
                <span style={s.menuItemText}>Pin for Everyone</span>
              </button>
              <button style={s.menuItem} onClick={() => { handlePinResource(selectedResource, true); setShowResourceMenu(false) }}>
                <span style={{ fontSize: 20, color: '#10b981' }}>📌</span>
                <span style={s.menuItemText}>Pin for Me Only</span>
              </button>
              <button style={s.menuItem} onClick={() => { handleShareResource(selectedResource); setShowResourceMenu(false) }}>
                <span style={{ fontSize: 20, color: '#6b7280' }}>📤</span>
                <span style={s.menuItemText}>Share</span>
              </button>
              <button style={s.menuItem} onClick={async () => {
                let urlToOpen = selectedResource.downloadUrl || ''
                if (selectedResource.id) {
                  try {
                    const downloadResult = await r2FileUploadService.getDownloadUrl(selectedResource.id)
                    if (downloadResult.downloadUrl) urlToOpen = downloadResult.downloadUrl
                  } catch (error) {
                    console.warn('[VaultScreen] Failed to get fresh URL:', error)
                  }
                }
                if (urlToOpen) {
                  const previewUrl = await getTemporaryPreviewUrl(urlToOpen)
                  setPdfUrl(previewUrl)
                  setPdfTitle(selectedResource.title)
                  setShowPdfViewer(true)
                }
                setShowResourceMenu(false)
              }}>
                <span style={{ fontSize: 20, color: '#6b7280' }}>📄</span>
                <span style={s.menuItemText}>Open in App</span>
              </button>
              <button style={s.menuItem} onClick={async () => {
                let urlToOpen = selectedResource.downloadUrl || ''
                if (selectedResource.id) {
                  try {
                    const downloadResult = await r2FileUploadService.getDownloadUrl(selectedResource.id)
                    if (downloadResult.downloadUrl) urlToOpen = downloadResult.downloadUrl
                  } catch (error) {
                    console.warn('[VaultScreen] Failed to get fresh URL:', error)
                  }
                }
                if (urlToOpen) {
                  setAiChatFileId(selectedResource.id)
                  const previewUrl = await getTemporaryPreviewUrl(urlToOpen)
                  setAiChatPdfUrl(previewUrl)
                  setAiChatPdfTitle(selectedResource.title)
                  setShowAIChat(true)
                }
                setShowResourceMenu(false)
              }}>
                <span style={{ fontSize: 20, color: '#10b981' }}>✨</span>
                <span style={s.menuItemText}>Chat with AI</span>
              </button>
              {isClassRep && !readOnly && (
                <button style={s.menuItem} onClick={() => { handleDeleteResource(selectedResource); setShowResourceMenu(false) }}>
                  <span style={{ fontSize: 20, color: '#ef4444' }}>🗑️</span>
                  <span style={{ ...s.menuItemText, color: '#ef4444' }}>Delete</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── PDF Viewer Modal ───────────────────────────────────────────────── */}
      {showPdfViewer && (
        <div style={s.pdfViewerOverlay}>
          <div style={s.pdfViewerHeader}>
            <span style={s.pdfViewerTitle}>{pdfTitle}</span>
            <button style={s.pdfCloseBtn} onClick={() => setShowPdfViewer(false)}>✕</button>
          </div>
          <div style={s.pdfViewerBody}>
            {previewDownloading && (
              <div style={s.previewLoadingBar}>
                <div className="spinner" />
                <span style={s.previewLoadingText}>Preparing local preview...</span>
              </div>
            )}
            <iframe
              src={pdfUrl}
              style={s.pdfIframe}
              title={pdfTitle}
            />
          </div>
        </div>
      )}

      {/* ── AI Chat Modal ──────────────────────────────────────────────── */}
      {showAIChat && (
        <AIChatModal
          fileId={aiChatFileId}
          pdfUrl={aiChatPdfUrl}
          pdfTitle={aiChatPdfTitle}
          onClose={() => setShowAIChat(false)}
        />
      )}
    </div>
  )
}

interface AIChatModalProps {
  fileId?: string
  pdfUrl?: string
  pdfTitle?: string
  onClose: () => void
}

function AIChatModal({ fileId, pdfUrl, pdfTitle, onClose }: AIChatModalProps) {
  const { user } = useWindowsAuth()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const [messages, setMessages] = useState<{ sender: 'user' | 'ai'; text: string }[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [documentContext, setDocumentContext] = useState<any>(null)
  const [contextReady, setContextReady] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [chatPersona, setChatPersona] = useState('')
  const [memoryHint, setMemoryHint] = useState('')

  useEffect(() => {
    setContextReady(false)
    setDocumentContext(null)
    setMessages([])
    setInput('')

    Promise.all([
      windowsStorage.getAIPersona(),
      windowsStorage.getAIMemoryImport(),
    ]).then(([persona, memory]) => {
      setChatPersona(persona)
      setMemoryHint(memory)
    }).catch(() => {})

    if (!fileId || !pdfTitle) {
      setContextReady(true)
      return
    }

    const initDoc = async () => {
      setExtracting(true)
      try {
        const context = await extractDocumentContext({
          id: fileId,
          title: pdfTitle,
          description: '',
          downloadUrl: pdfUrl,
          category: 'document',
        })
        setDocumentContext(context)
      } catch (error) {
        console.error('[VaultAI] Failed to initialize document:', error)
        setDocumentContext({
          title: pdfTitle,
          content: `DOCUMENT: ${pdfTitle}\n\n[Text extraction failed. Answer based on document title only.]`,
          type: 'document',
        })
      } finally {
        setContextReady(true)
        setExtracting(false)
      }
    }
    initDoc()
  }, [fileId, pdfUrl, pdfTitle])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    if (!input.trim() || loading || !contextReady) return
    const userMessage = input.trim()
    setInput('')
    setLoading(true)
    setMessages(prev => [...prev, { sender: 'user', text: userMessage }])

    try {
      const conversationHistory = messages.map(m => ({
        role: m.sender === 'user' ? 'user' as const : 'assistant' as const,
        content: m.text,
      }))
      const ctx = documentContext ?? {
        title: 'General',
        content: 'No specific document loaded.',
        type: 'document',
      }
      const aiResponse = await queryVaultAI(userMessage, ctx, conversationHistory, fileId, {
        persona: chatPersona,
        memory: memoryHint,
      })
      setMessages(prev => [...prev, { sender: 'ai', text: aiResponse }])
    } catch (err) {
      console.error('[VaultAI] Error:', err)
      setMessages(prev => [...prev, { sender: 'ai', text: 'Sorry, something went wrong. Please try again.' }])
    }
    setLoading(false)
  }

  const canSend = input.trim().length > 0 && !loading && contextReady

  return (
    <div style={s.aiChatOverlay}>
      <div style={s.aiChatContainer}>
        {/* Header */}
        <div style={s.aiChatHeader}>
          <button style={s.aiChatBackBtn} onClick={onClose}>←</button>
          <div style={s.aiChatHeaderCenter}>
            <div style={s.aiChatTitle}>{pdfTitle || 'Vault AI Assistant'}</div>
            <div style={s.aiChatSubtitle}>Chat with AI about your document</div>
          </div>
          <button style={s.aiChatClearBtn} onClick={() => { setMessages([]); setInput('') }}>🗑️</button>
        </div>

        {/* Extracting banner */}
        {extracting && (
          <div style={s.extractingBanner}>
            <div className="spinner" />
            <span style={s.extractingText}>Reading document…</span>
          </div>
        )}

        {/* Split view */}
        <div style={s.aiChatSplit}>
          {/* PDF Preview (top 40%) */}
          <div style={s.aiChatPdfContainer}>
            <div style={s.aiChatPdfHeader}>📄 Document Preview</div>
            {pdfUrl ? (
              <iframe
                src={pdfUrl}
                style={s.aiChatPdfIframe}
                title="PDF Preview"
              />
            ) : (
              <div style={s.aiChatPdfEmpty}>
                <span style={{ fontSize: 32, color: '#374151' }}>📄</span>
                <span style={s.aiChatEmptyText}>No document selected</span>
              </div>
            )}
          </div>

          {/* Chat (bottom 60%) */}
          <div style={s.aiChatMessages}>
            <div style={s.aiChatMessagesHeader}>
              <span style={s.aiChatMessagesTitle}>💬 AI Assistant</span>
              <span style={s.aiChatMessagesSub}>
                {contextReady ? 'Ask questions about your document' : 'Preparing document context…'}
              </span>
              {(chatPersona || memoryHint) && (
                <div style={s.aiChatMemoryBar}>
                  {chatPersona && <span style={s.aiChatMemoryPill}>Persona saved</span>}
                  {memoryHint && <span style={s.aiChatMemoryPill}>Memory imported</span>}
                </div>
              )}
            </div>

            <div style={s.aiChatMessagesList}>
              {messages.length === 0 && !loading && (
                <div style={s.aiChatEmpty}>
                  <span style={{ fontSize: 28, color: '#10b981' }}>✨</span>
                  <span style={s.aiChatEmptyTitle}>Ask about your notes</span>
                  <span style={s.aiChatEmptySub}>
                    {contextReady ? 'Get summaries, explanations, or study help' : 'Loading document…'}
                  </span>
                </div>
              )}

              {messages.map((msg, idx) => (
                <div key={idx} style={{
                  ...s.chatMsgRow,
                  justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                }}>
                  <div style={{
                    ...s.chatMsgBubble,
                    ...(msg.sender === 'user' ? s.chatMsgBubbleUser : s.chatMsgBubbleAI),
                  }}>
                    <span style={{
                      ...s.chatMsgText,
                      ...(msg.sender === 'user' ? s.chatMsgTextUser : {}),
                    }}>
                      {msg.text}
                    </span>
                  </div>
                </div>
              ))}

              {loading && (
                <div style={{ ...s.chatMsgRow, justifyContent: 'flex-start' }}>
                  <div style={{ ...s.chatMsgBubble, ...s.chatMsgBubbleAI }}>
                    <div style={s.typingContainer}>
                      <div style={{ ...s.typingDot, opacity: 0.3 }} />
                      <div style={{ ...s.typingDot, opacity: 0.5 }} />
                      <div style={{ ...s.typingDot, opacity: 0.7 }} />
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div style={s.aiChatInputRow}>
              <input
                style={s.aiChatInput}
                placeholder={contextReady ? 'Ask about the document...' : 'Preparing document…'}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
                disabled={!contextReady || loading}
              />
              <button
                style={{ ...s.aiChatSendBtn, ...(!canSend ? s.aiChatSendBtnOff : {}) }}
                onClick={handleSend}
                disabled={!canSend}
              >
                {loading ? (
                  <div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
                ) : (
                  <span style={{ fontSize: 16, color: '#000' }}>↑</span>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    backgroundColor: '#000000',
    position: 'relative',
    overflow: 'hidden',
  },
  gradient: {
    flex: 1,
    background: 'linear-gradient(180deg, #000000 0%, #021a10 50%, #000000 100%)',
    padding: '16px',
    overflow: 'auto',
    paddingBottom: 100,
  },
  searchWrapper: {
    display: 'flex',
    alignItems: 'center',
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    border: '1px solid #1c2e27',
    padding: '0 12px',
    marginBottom: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    padding: '11px 0',
    color: '#ffffff',
    fontSize: 13,
    background: 'transparent',
    border: 'none',
    outline: 'none',
  },
  clearBtn: {
    background: 'none',
    border: 'none',
    color: '#4b5563',
    cursor: 'pointer',
    fontSize: 14,
    padding: 4,
  },
  filterScroll: {
    marginBottom: 16,
    overflow: 'auto',
  },
  filterRow: {
    display: 'flex',
    gap: 8,
    paddingRight: 4,
  },
  filterChip: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#0d0d0d',
    padding: '7px 12px',
    borderRadius: 20,
    border: '1px solid #1c2e27',
    cursor: 'pointer',
    whiteSpace: 'nowrap' as const,
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  filterChipActive: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
  },
  filterChipText: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: 0.2,
  },
  filterChipTextActive: {
    color: '#10b981',
  },
  statsRow: {
    display: 'flex',
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    padding: '12px 10px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4,
    border: '1px solid #1c2e27',
  },
  statIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#064e3b',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  statNumber: {
    color: '#10b981',
    fontSize: 20,
    fontWeight: 700,
    letterSpacing: -0.5,
  },
  statLabel: {
    color: '#4b5563',
    fontSize: 10,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  starredToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#0d0d0d',
    padding: '7px 12px',
    borderRadius: 20,
    border: '1px solid #1c2e27',
    cursor: 'pointer',
    marginBottom: 16,
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  starredToggleActive: {
    backgroundColor: '#1a0a0a',
    borderColor: '#7f1d1d',
  },
  starredToggleText: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: 600,
  },
  starredToggleTextActive: {
    color: '#f87171',
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#1c2e27',
  },
  sectionHeaderText: {
    color: '#4b5563',
    fontSize: 10,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    whiteSpace: 'nowrap' as const,
  },
  resourceList: {
    flex: 1,
  },
  resourceCard: {
    marginBottom: 12,
  },
  messageBubble: {
    backgroundColor: '#0d1f18',
    borderRadius: 16,
    border: '1px solid #1c2e27',
    padding: 12,
    cursor: 'pointer',
    transition: 'opacity 0.15s',
  },
  bubbleHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  bubbleIcon: {
    fontSize: 14,
    color: '#10b981',
  },
  uploaderName: {
    color: '#10b981',
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: 0.2,
  },
  metaDot: {
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#4b5563',
    display: 'inline-block',
  },
  metaText: {
    color: '#4b5563',
    fontSize: 10,
  },
  bubbleContent: {
    flex: 1,
  },
  resourceTitle: {
    color: '#f0fdf4',
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 6,
    lineHeight: '20px',
    wordBreak: 'break-word' as const,
  },
  resourceDescription: {
    color: '#9ca3af',
    fontSize: 12,
    lineHeight: '18px',
    marginBottom: 8,
  },
  statusRow: {
    marginBottom: 8,
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  aiStatusRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  aiStatusLabel: {
    fontSize: 9,
    color: '#3b82f6',
    fontWeight: 600,
  },
  aiStatusPercent: {
    fontSize: 9,
    color: '#6b7280',
  },
  aiReadyLabel: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: 600,
  },
  progressTrack: {
    height: 3,
    backgroundColor: '#1f2937',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3b82f6',
    borderRadius: 2,
  },
  actionBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTop: '1px solid #1c2e27',
    marginTop: 8,
  },
  categoryBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#064e3b',
    padding: '2px 6px',
    borderRadius: 4,
    border: '1px solid #10b981',
  },
  categoryBadgeText: {
    color: '#10b981',
    fontSize: 9,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  cardMetaGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  actionButtonsRow: {
    display: 'flex',
    gap: 8,
    padding: '8px 4px 0',
  },
  actionBtnEdit: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: '8px 4px',
    borderRadius: 8,
    border: '1px solid #1c2e27',
    backgroundColor: '#0d1f18',
    cursor: 'pointer',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  actionBtnStar: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: '8px 4px',
    borderRadius: 8,
    border: '1px solid #1c2e27',
    backgroundColor: '#0d0d0d',
    cursor: 'pointer',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  actionBtnDelete: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: '8px 4px',
    borderRadius: 8,
    border: '1px solid #7f1d1d',
    backgroundColor: '#1a0505',
    cursor: 'pointer',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  actionBtnIcon: {
    fontSize: 12,
  },
  actionBtnText: {
    color: '#9ca3af',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.3,
  },
  loadingContainer: {
    paddingTop: 60,
    paddingBottom: 60,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#4b5563',
    fontSize: 13,
  },
  emptyState: {
    paddingTop: 60,
    paddingBottom: 60,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 12,
  },
  emptyIconWrapper: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: '#0d0d0d',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '1px solid #1c2e27',
    marginBottom: 4,
  },
  emptyTitle: {
    color: '#374151',
    fontSize: 15,
    fontWeight: 600,
  },
  emptyText: {
    color: '#4b5563',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: '20px',
    padding: '0 32px',
  },
  fab: {
    position: 'fixed',
    bottom: 80,
    right: 20,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '14px 20px',
    borderRadius: 28,
    backgroundColor: '#10b981',
    border: 'none',
    cursor: 'pointer',
    zIndex: 100,
    boxShadow: '0 6px 12px rgba(16,185,129,0.4)',
    color: 'inherit',
    fontFamily: 'inherit',
  },
  fabText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 700,
    letterSpacing: 0.3,
  },
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.85)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  addModalContent: {
    backgroundColor: '#080808',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    border: '1px solid #1c2e27',
    padding: 24,
    paddingBottom: 40,
    width: '90%',
    maxWidth: 480,
    maxHeight: '90vh',
    overflow: 'auto',
  },
  modalContent: {
    backgroundColor: '#080808',
    border: '1px solid #1c2e27',
    borderRadius: 16,
    padding: 24,
    width: '90%',
    maxWidth: 420,
  },
  modalHandle: {
    width: 36,
    height: 4,
    backgroundColor: '#1c2e27',
    borderRadius: 2,
    margin: '0 auto 20px',
  },
  modalTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  modalTitleIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#064e3b',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 700,
    letterSpacing: -0.3,
  },
  filePicker: {
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    border: '1.5px dashed #1c2e27',
    padding: 20,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
    cursor: 'pointer',
  },
  filePickerActive: {
    borderColor: '#10b981',
    backgroundColor: '#0d1f18',
  },
  filePickerText: {
    color: '#6b7280',
    fontSize: 13,
    fontWeight: 500,
  },
  filePickerName: {
    color: '#10b981',
    fontSize: 13,
    fontWeight: 600,
    textAlign: 'center',
  },
  filePickerHint: {
    color: '#374151',
    fontSize: 11,
  },
  inputWrapper: {
    display: 'flex',
    alignItems: 'center',
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    border: '1px solid #1c2e27',
    padding: '0 12px',
    marginBottom: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    padding: '12px 0',
    color: '#ffffff',
    fontSize: 14,
    background: 'transparent',
    border: 'none',
    outline: 'none',
    fontFamily: 'inherit',
  },
  textAreaWrapper: {
    alignItems: 'flex-start',
    paddingTop: 12,
  },
  textArea: {
    height: 80,
    resize: 'vertical' as const,
    lineHeight: '20px',
  },
  fieldLabel: {
    color: '#4b5563',
    fontSize: 10,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
    marginTop: 4,
  },
  categoryGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  catChip: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#0d0d0d',
    padding: '7px 11px',
    borderRadius: 8,
    border: '1px solid #1c2e27',
    cursor: 'pointer',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  catChipActive: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
  },
  catChipText: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: 600,
  },
  catChipTextActive: {
    color: '#10b981',
  },
  progressContainer: {
    marginBottom: 16,
    gap: 6,
  },
  progressHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: 600,
  },
  progressPercent: {
    color: '#10b981',
    fontSize: 12,
    fontWeight: 700,
  },
  modalActions: {
    display: 'flex',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '13px 8px',
    borderRadius: 10,
    backgroundColor: '#0d0d0d',
    border: '1px solid #1c2e27',
    cursor: 'pointer',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  cancelBtnText: {
    color: '#6b7280',
    fontSize: 14,
    fontWeight: 600,
  },
  submitBtn: {
    flex: 2,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '13px 8px',
    borderRadius: 10,
    backgroundColor: '#10b981',
    border: 'none',
    cursor: 'pointer',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 700,
  },
  menuOverlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  menuContainer: {
    backgroundColor: '#080808',
    borderRadius: 16,
    width: '90%',
    maxWidth: 320,
    border: '1px solid #1c2e27',
  },
  menuHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottom: '1px solid #1c2e27',
  },
  menuTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 700,
  },
  menuCloseBtn: {
    background: 'none',
    border: 'none',
    color: '#ffffff',
    fontSize: 20,
    cursor: 'pointer',
    padding: 4,
  },
  menuContent: {
    paddingTop: 8,
    paddingBottom: 8,
  },
  menuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    padding: '16px 20px',
    background: 'none',
    border: 'none',
    width: '100%',
    cursor: 'pointer',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 'inherit',
    textAlign: 'left' as const,
  },
  menuItemText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 500,
  },
  pdfViewerOverlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: '#000000',
    zIndex: 1000,
    display: 'flex',
    flexDirection: 'column',
  },
  pdfViewerHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    backgroundColor: '#080808',
    borderBottom: '1px solid #1c2e27',
    minHeight: 60,
  },
  pdfViewerTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 700,
    flex: 1,
    marginRight: 16,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  pdfCloseBtn: {
    background: 'none',
    border: 'none',
    color: '#ffffff',
    fontSize: 20,
    cursor: 'pointer',
    padding: 4,
  },
  pdfViewerBody: {
    flex: 1,
    position: 'relative' as const,
  },
  previewLoadingBar: {
    position: 'absolute' as const,
    top: 12,
    left: 12,
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '8px 12px',
    backgroundColor: 'rgba(0,0,0,0.78)',
    border: '1px solid #1c2e27',
    borderRadius: 2,
  },
  previewLoadingText: {
    color: '#10b981',
    fontSize: 12,
    fontWeight: 600,
  },
  pdfIframe: {
    width: '100%',
    height: '100%',
    border: 'none',
  },
  aiChatOverlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: '#000000',
    zIndex: 1001,
    display: 'flex',
    height: '100vh',
    overflow: 'hidden',
  },
  aiChatContainer: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
  },
  aiChatHeader: {
    display: 'flex',
    alignItems: 'center',
    padding: '12px 16px',
    backgroundColor: '#080808',
    borderBottom: '1px solid #1c2e27',
    gap: 12,
  },
  aiChatBackBtn: {
    background: 'none',
    border: 'none',
    color: '#10b981',
    fontSize: 20,
    cursor: 'pointer',
    padding: 0,
  },
  aiChatHeaderCenter: {
    flex: 1,
  },
  aiChatTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 700,
  },
  aiChatSubtitle: {
    color: '#10b981',
    fontSize: 11,
    fontWeight: 600,
  },
  aiChatClearBtn: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontSize: 18,
    padding: 4,
  },
  extractingBanner: {
    padding: '8px 16px',
    backgroundColor: '#0a1a12',
    borderBottom: '1px solid #1c2e27',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  extractingText: {
    color: '#6b7280',
    fontSize: 11,
  },
  aiChatSplit: {
    flex: 1,
    display: 'flex',
    flexDirection: 'row',
    minHeight: 0,
    overflow: 'hidden',
  },
  aiChatPdfContainer: {
    flex: 1,
    backgroundColor: '#020704',
    borderRight: '1px solid #1c2e27',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
  },
  aiChatPdfHeader: {
    padding: '12px 16px',
    backgroundColor: '#080808',
    borderBottom: '1px solid #1c2e27',
    color: '#10b981',
    fontSize: 12,
    fontWeight: 600,
  },
  aiChatPdfIframe: {
    flex: 1,
    border: 'none',
  },
  aiChatPdfEmpty: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  aiChatEmptyText: {
    color: '#6b7280',
    fontSize: 13,
  },
  aiChatMessages: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: '#020704',
    minHeight: 0,
    overflow: 'hidden',
  },
  aiChatMessagesHeader: {
    padding: '12px 16px',
    backgroundColor: '#080808',
    borderBottom: '1px solid #1c2e27',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    flexShrink: 0,
  },
  aiChatMessagesTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 700,
  },
  aiChatMessagesSub: {
    color: '#6b7280',
    fontSize: 11,
  },
  aiChatMessagesList: {
    flex: 1,
    padding: '12px 16px',
    overflowY: 'auto',
    minHeight: 0,
  },
  aiChatEmpty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 40,
    gap: 8,
  },
  aiChatEmptyTitle: {
    color: '#d1fae5',
    fontSize: 15,
    fontWeight: 600,
  },
  aiChatEmptySub: {
    color: '#374151',
    fontSize: 12,
  },
  chatMsgRow: {
    display: 'flex',
    marginBottom: 10,
  },
  chatMsgBubble: {
    maxWidth: '80%',
    padding: '8px 12px',
    borderRadius: 12,
  },
  chatMsgBubbleUser: {
    backgroundColor: '#10b981',
    borderBottomRightRadius: 4,
  },
  chatMsgBubbleAI: {
    backgroundColor: '#0a0a0a',
    border: '1px solid #1a1a1a',
    borderBottomLeftRadius: 4,
  },
  chatMsgText: {
    color: '#d1fae5',
    fontSize: 13,
    lineHeight: '18px',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
  },
  chatMsgTextUser: {
    color: '#000000',
    fontWeight: 500,
  },
  typingContainer: {
    display: 'flex',
    gap: 4,
    padding: 4,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
  },
  aiChatInputRow: {
    display: 'flex',
    alignItems: 'flex-end',
    padding: '10px 12px',
    gap: 8,
    backgroundColor: '#080808',
    borderTop: '1px solid #1c2e27',
    flexShrink: 0,
  },
  aiChatInput: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    border: '1px solid #1a1a1a',
    borderRadius: 12,
    padding: '10px 14px',
    color: '#ffffff',
    fontSize: 13,
    outline: 'none',
    fontFamily: 'inherit',
  },
  aiChatSendBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#10b981',
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  },
  aiChatSendBtnOff: {
    opacity: 0.5,
  },
  aiChatMemoryBar: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
    marginTop: 6,
  },
  aiChatMemoryPill: {
    fontSize: 10,
    color: '#10b981',
    border: '1px solid #1c2e27',
    backgroundColor: '#07110d',
    padding: '4px 8px',
    borderRadius: 999,
  },
}
