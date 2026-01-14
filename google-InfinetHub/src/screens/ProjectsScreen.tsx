import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { NavigationProp, RouteProp } from "@react-navigation/native";
import type { TabParamList } from "@navigation/AppTabs";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Keyboard,
  Linking,
  Platform,
  Animated
} from "react-native";
// @ts-ignore
import { Ionicons } from "@expo/vector-icons";
import { v4 as uuid } from "uuid";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as MediaLibrary from "expo-media-library";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { SectionHeader } from "@components/SectionHeader";
import { useAppData } from "@contexts/AppDataContext";
import { useAuth } from "@contexts/AuthContext";
import { useTheme } from "@contexts/ThemeContext";
import { api } from "@services/api";
import { getColors, radius, spacing } from "@utils/theme";
import { getItem, saveItem, StorageKeys } from "@store/storage";
import type { Activity, Invoice, Project, ProjectHistoryItem, Ticket, TicketReply, UserServiceAssignment, ProjectRequest, ServiceType } from "@types";

// Helper function for user-specific Projects UI state key
const getUserProjectsUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.PROJECTS_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.PROJECTS_UI_STATE}:${sanitizedEmail}`;
};

// Helper function to copy file to persistent storage
const copyFileToPersistentStorage = async (sourceUri: string, fileName: string): Promise<string> => {
  try {
    const persistentDir = FileSystem.documentDirectory + "project_files/";
    // Ensure directory exists
    const dirInfo = await FileSystem.getInfoAsync(persistentDir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(persistentDir, { intermediates: true });
    }
    // Create unique filename with timestamp
    const timestamp = Date.now();
    const sanitizedFileName = fileName.replace(/[^a-z0-9._-]/gi, '_');
    const persistentPath = `${persistentDir}${timestamp}_${sanitizedFileName}`;
    // Copy file to persistent location
    await FileSystem.copyAsync({
      from: sourceUri,
      to: persistentPath
    });
    return persistentPath;
  } catch (error) {
    if (__DEV__) {
      console.warn("Failed to copy file to persistent storage", error);
    }
    // Fallback to original URI if copy fails
    return sourceUri;
  }
};

// Security: File validation helper functions
const ALLOWED_FILE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.pdf', '.doc', '.docx', '.html', '.txt'];
const ALLOWED_INVOICE_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx', '.html'];
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_DOCUMENT_SIZE = 50 * 1024 * 1024; // 50MB
const MAX_INVOICE_SIZE = 50 * 1024 * 1024; // 50MB

const getFileExtension = (fileName: string): string => {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1) return '';
  return fileName.substring(lastDot).toLowerCase();
};

const isImageFile = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'].includes(ext);
};

const validateFileType = (fileName: string, allowedExtensions: string[]): boolean => {
  const ext = getFileExtension(fileName);
  return allowedExtensions.includes(ext);
};

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
};

// Type for Projects UI state
type ProjectsUIState = {
  selectedProjectId: string | null;
  activeTab: ProjectTab;
  newTicketSubject: string;
  newTicketMessage: string;
  fileUploadName: string;
  fileUploadUri: string | null;
  invoiceUploadTitle: string;
  invoiceUploadAmount: string;
  invoiceUploadUri: string | null;
  selectedTicketId: string | null;
  selectedInvoiceId: string | null;
  ticketReplyMessage: string;
  showNewTicketForm: boolean;
  showFileUploadForm: boolean;
  showInvoiceUploadForm: boolean;
};

type ProjectTab = "overview" | "tickets" | "files" | "invoices";

// Animated Arrow Component that points down
const AnimatedDownArrow: React.FC<{ visible?: boolean; color?: string }> = ({ visible = true, color = "#00F0FF" }) => {
  const translateY = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    if (!visible) return;

    const bounceAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(translateY, {
          toValue: 8,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );

    bounceAnimation.start();

    return () => {
      bounceAnimation.stop();
      translateY.setValue(0);
    };
  }, [visible, translateY]);

  if (!visible) return null;

  return (
    <View style={{ alignItems: 'center', marginVertical: spacing.sm }}>
      <Animated.View
        style={{
          transform: [{ translateY }],
        }}
      >
        <Ionicons name="chevron-down" size={24} color={color} />
      </Animated.View>
    </View>
  );
};

// RippleButton Component with animated ripple effect
interface RippleButtonProps {
  onPress: () => void;
  style?: any;
  children: React.ReactNode;
}

const RippleButton: React.FC<RippleButtonProps> = ({ onPress, style, children }) => {
  const scale = React.useRef(new Animated.Value(0)).current;
  const opacity = React.useRef(new Animated.Value(0.6)).current;
  const [rippleVisible, setRippleVisible] = React.useState(false);

  const handlePress = () => {
    // Reset and start ripple animation
    scale.setValue(0);
    opacity.setValue(0.6);
    setRippleVisible(true);

    Animated.parallel([
      Animated.timing(scale, {
        toValue: 3,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setRippleVisible(false);
    });

    onPress();
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      style={[style, { overflow: 'hidden' }]}
      activeOpacity={0.9}
    >
      {children}
      {rippleVisible && (
        <Animated.View
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: 120,
            height: 120,
            borderRadius: 60,
            backgroundColor: '#87CEEB',
            transform: [
              { translateX: -60 },
              { translateY: -60 },
              { scale: scale },
            ],
            opacity: opacity,
          }}
        />
      )}
    </TouchableOpacity>
  );
};

const ProjectsScreen = () => {
  const navigation = useNavigation<NavigationProp<TabParamList>>();
  const route = useRoute<RouteProp<TabParamList, "Projects">>();
  const { projects, invoices, refreshAll, isRefreshing, notifications, projectHistory, loadProjectHistory, appendProjectHistory, refreshNotifications, cacheVersion, pushNotification } = useAppData();
  const { user, token } = useAuth();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  
  // Track recent uploads to prevent immediate reload
  const recentUploadRef = React.useRef<{ timestamp: number; entryId: string } | null>(null);
  
  // Track last refresh to prevent excessive refreshes
  const lastProjectsRefreshRef = React.useRef<number>(0);
  const lastServiceProjectsRefreshRef = React.useRef<number>(0);
  const isLoadingServiceProjectsRef = React.useRef<boolean>(false);
  
  // Refresh notifications when Projects screen is focused to ensure latest notifications are shown
  useFocusEffect(
    React.useCallback(() => {
      if (user?.id) {
        // Debounce: Don't refresh if we refreshed less than 3 seconds ago
        const now = Date.now();
        if (now - lastProjectsRefreshRef.current < 3000) {
          return;
        }
        lastProjectsRefreshRef.current = now;
        refreshNotifications().catch((error) => {
          if (__DEV__) {
            console.warn("Failed to refresh notifications", error);
          }
        });
        // Only reload project history if we didn't just upload something (within last 5 seconds)
        if (!recentUploadRef.current || (now - recentUploadRef.current.timestamp) > 5000) {
        loadProjectHistory().catch((error) => {
          if (__DEV__) {
            console.warn("Failed to reload project history", error);
          }
        });
        }
      }
    }, [user?.id, refreshNotifications, loadProjectHistory])
  );
  
  // Count unread project-related notifications (only from admin, not user-initiated actions)
  // Exclude user-initiated actions (File Uploaded, Invoice Uploaded, Ticket Submitted)
  // BUT allow admin actions like "Progress Update" and "Project Completed" even if they have source="projects"
  const unreadCount = useMemo(() => {
    return notifications.filter(
      (n) => {
        if (n.read) return false;
        if (n.type !== "Project" && n.type !== "Invoice" && n.type !== "Ticket") return false;
        
        // Exclude user-initiated actions
        const isUserAction = 
          n.title === "File Uploaded" ||
          n.title === "Invoice/Receipt Uploaded" ||
          n.title === "New Ticket Submitted" ||
          n.title === "Ticket Submitted" ||
          n.title.includes("File Uploaded") ||
          n.title.includes("Invoice Uploaded") ||
          n.title.includes("Ticket Submitted");
        
        // Exclude "Ticket Closed by Admin" and "Ticket Closed by User" - keep only "Ticket Closed" notification
        const isTicketClosedByAdmin = n.title === "Ticket Closed by Admin";
        const isTicketClosedByUser = n.title === "Ticket Closed by User";
        
        if (isUserAction || isTicketClosedByAdmin || isTicketClosedByUser) return false;
        
        // If source is "projects", only allow admin actions (Progress Update, Project Completed)
        if (n.source === "projects") {
          return n.title === "Progress Update" || n.title === "Project Completed";
        }
        
        // All other notifications with different sources are allowed
        return true;
      }
    ).length;
  }, [notifications]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProjectTab>("overview");
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [receiptUrl, setReceiptUrl] = useState("");
  const [showNewTicketForm, setShowNewTicketForm] = useState(false);
  const [newTicketSubject, setNewTicketSubject] = useState("");
  const [newTicketMessage, setNewTicketMessage] = useState("");
  const [showFileUploadForm, setShowFileUploadForm] = useState(false);
  const [fileUploadName, setFileUploadName] = useState("");
  const [fileUploadUri, setFileUploadUri] = useState<string | null>(null);
  const [showInvoiceUploadForm, setShowInvoiceUploadForm] = useState(false);
  const [invoiceUploadTitle, setInvoiceUploadTitle] = useState("");
  const [invoiceUploadAmount, setInvoiceUploadAmount] = useState("");
  const [invoiceUploadUri, setInvoiceUploadUri] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [ticketReplyMessage, setTicketReplyMessage] = useState("");
  const [ticketUpdateTrigger, setTicketUpdateTrigger] = useState(0);

  // Load user service assignments and project requests
  const [userServiceProjects, setUserServiceProjects] = useState<Project[]>([]);
  const [projectRequests, setProjectRequests] = useState<ProjectRequest[]>([]);
  
  // Project creation modal state
  const [showProjectCreationModal, setShowProjectCreationModal] = useState(false);
  const [selectedServiceType, setSelectedServiceType] = useState<ServiceType>("Web App");
  const [currentStep, setCurrentStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Step 1: Project Details
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectGoals, setProjectGoals] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [budgetRange, setBudgetRange] = useState("");
  const [timeline, setTimeline] = useState("");
  
  // Step 2: Contact Details
  const [contactName, setContactName] = useState(user?.name || "");
  const [contactEmail, setContactEmail] = useState(user?.email || "");
  const [contactPhone, setContactPhone] = useState("");
  const [company, setCompany] = useState(user?.company || "");
  const [additionalNotes, setAdditionalNotes] = useState("");
  
  // Load Projects UI state from storage
  useEffect(() => {
    const loadProjectsUIState = async () => {
      try {
        const key = getUserProjectsUIStateKey(user?.email);
        const stored = await getItem<ProjectsUIState>(key);
        if (stored) {
          setSelectedProjectId(stored.selectedProjectId);
          setActiveTab(stored.activeTab ?? "overview");
          setNewTicketSubject(stored.newTicketSubject ?? "");
          setNewTicketMessage(stored.newTicketMessage ?? "");
          setFileUploadName(stored.fileUploadName ?? "");
          setFileUploadUri(stored.fileUploadUri);
          setInvoiceUploadTitle(stored.invoiceUploadTitle ?? "");
          setInvoiceUploadAmount(stored.invoiceUploadAmount ?? "");
          setInvoiceUploadUri(stored.invoiceUploadUri);
          setTicketReplyMessage(stored.ticketReplyMessage ?? "");
          setShowNewTicketForm(stored.showNewTicketForm ?? false);
          setShowFileUploadForm(stored.showFileUploadForm ?? false);
          setShowInvoiceUploadForm(stored.showInvoiceUploadForm ?? false);
        }
      } catch (error) {
        if (__DEV__) {
          console.warn("Failed to load Projects UI state", error);
        }
      }
    };
    if (user?.email) {
      loadProjectsUIState().catch(() => undefined);
    }
  }, [user?.email]);

  // Persist Projects UI state (debounced)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const state: ProjectsUIState = {
        selectedProjectId,
        activeTab,
        newTicketSubject,
        newTicketMessage,
        fileUploadName,
        fileUploadUri,
        invoiceUploadTitle,
        invoiceUploadAmount,
        invoiceUploadUri,
        selectedTicketId: selectedTicket?.id ?? null,
        selectedInvoiceId: selectedInvoice?.id ?? null,
        ticketReplyMessage,
        showNewTicketForm,
        showFileUploadForm,
        showInvoiceUploadForm
      };
      const key = getUserProjectsUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [
    selectedProjectId, activeTab, newTicketSubject, newTicketMessage, fileUploadName, fileUploadUri,
    invoiceUploadTitle, invoiceUploadAmount, invoiceUploadUri, selectedTicket, selectedInvoice,
    ticketReplyMessage, showNewTicketForm, showFileUploadForm, showInvoiceUploadForm, user?.email
  ]);
  
  const loadServiceProjects = React.useCallback(async () => {
    // Prevent multiple simultaneous calls
    if (isLoadingServiceProjectsRef.current) {
      if (__DEV__) {
        console.log('[loadServiceProjects] iOS - Already loading, skipping');
      }
      return;
    }
    
    if (!user?.email) {
      if (__DEV__) {
        console.log('[loadServiceProjects] iOS - No user email, skipping');
      }
      return;
    }
    
    isLoadingServiceProjectsRef.current = true;
    
    try {
      const userEmail = user.email;
      
      // Try to fetch from backend first (for cross-device sync)
      const backendResponse = await api.getUserServiceAssignments(token);
      
      let userAssignments: UserServiceAssignment[] = [];
      
      if (backendResponse.ok && backendResponse.data?.assignments) {
        // Use backend data if available
        const backendAssignments = backendResponse.data.assignments.map((a: any) => ({
          email: a.email,
          serviceType: a.serviceType,
          projectId: a.projectId,
          progress: a.progress,
          dueDate: a.dueDate,
          assignedAt: a.assignedAt
        }));
        
        // Filter for current user (case-insensitive email comparison with trimming)
        const userEmailLower = (userEmail || '').trim().toLowerCase();
        userAssignments = backendAssignments.filter((a) => {
          const assignmentEmailLower = (a.email || '').trim().toLowerCase();
          return assignmentEmailLower === userEmailLower;
        });
        
        if (__DEV__) {
          console.log('[loadServiceProjects] iOS - User assignments from backend:', {
            totalAssignments: backendAssignments.length,
            userEmail: userEmail,
            userEmailLower: userEmailLower,
            filteredCount: userAssignments.length,
            sampleAssignments: backendAssignments.slice(0, 3).map(a => ({
              email: a.email,
              emailLower: (a.email || '').toLowerCase(),
              serviceType: a.serviceType,
              projectId: a.projectId
            }))
          });
        }
        
        // Also sync to local storage for offline support
        await saveItem(StorageKeys.USER_SERVICE_ASSIGNMENTS, backendAssignments);
      } else {
        // Backend failed - fallback to local storage
        const assignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
        const userEmailLower = (userEmail || '').trim().toLowerCase();
        userAssignments = assignments.filter((a) => {
          const assignmentEmailLower = (a.email || '').trim().toLowerCase();
          return assignmentEmailLower === userEmailLower;
        });
      }
    
      // Convert assignments to Project objects
      // These are confirmed projects, so they should show as "In Progress"
      const serviceProjects: Project[] = userAssignments.map((assignment) => {
        if (!assignment.projectId) {
          if (__DEV__) {
            console.warn('[loadServiceProjects] iOS - Assignment missing projectId:', assignment);
          }
        }
        return {
          id: assignment.projectId || `temp-${assignment.serviceType}-${Date.now()}`,
          name: assignment.serviceType,
          status: (assignment.progress || 0) >= 100 ? "Completed" as const : "In Progress" as const,
          progress: assignment.progress || 0,
          dueDate: assignment.dueDate || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0], // Use assigned due date or default to 90 days from now
          description: `Your ${assignment.serviceType} development project. Track progress, submit tickets, and manage files here.`,
          tickets: [],
          files: []
        };
      }).filter(p => p.id && !p.id.startsWith('temp-')); // Filter out temporary projects without projectId
    
      if (__DEV__) {
        console.log('[loadServiceProjects] iOS - Setting service projects:', {
          userAssignmentsCount: userAssignments.length,
          serviceProjectsCount: serviceProjects.length,
          serviceProjects: serviceProjects.map(p => ({
            id: p.id,
            name: p.name,
            status: p.status,
            progress: p.progress
          }))
        });
      }
    
      // Only update state if we have projects or if we explicitly want to clear it
      if (serviceProjects.length > 0 || userAssignments.length === 0) {
        setUserServiceProjects(serviceProjects);
      } else {
        if (__DEV__) {
          console.warn('[loadServiceProjects] iOS - Not updating state - projects filtered out but assignments exist');
        }
      }
    } catch (error: any) {
      // If backend call fails, use local storage as fallback
      if (__DEV__) {
        console.error("[loadServiceProjects] iOS - Exception caught, using local storage", error);
      }
      const assignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
      const userEmailLower = (user?.email || '').trim().toLowerCase();
      const userAssignments = assignments.filter((a) => {
        const assignmentEmailLower = (a.email || '').trim().toLowerCase();
        return assignmentEmailLower === userEmailLower;
      });
      
      const serviceProjects: Project[] = userAssignments.map((assignment) => {
        if (!assignment.projectId) {
          if (__DEV__) {
            console.warn('[loadServiceProjects] iOS - Assignment missing projectId (error fallback):', assignment);
          }
        }
        return {
          id: assignment.projectId || `temp-${assignment.serviceType}-${Date.now()}`,
          name: assignment.serviceType,
          status: (assignment.progress || 0) >= 100 ? "Completed" as const : "In Progress" as const,
          progress: assignment.progress || 0,
          dueDate: assignment.dueDate || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
          description: `Your ${assignment.serviceType} development project. Track progress, submit tickets, and manage files here.`,
          tickets: [],
          files: []
        };
      }).filter(p => p.id && !p.id.startsWith('temp-')); // Filter out temporary projects without projectId
      
      if (__DEV__) {
        console.log('[loadServiceProjects] iOS - Setting service projects (error fallback):', {
          serviceProjectsCount: serviceProjects.length,
          serviceProjects: serviceProjects.map(p => ({ id: p.id, name: p.name, status: p.status }))
        });
      }
      
      setUserServiceProjects(serviceProjects);
    } finally {
      isLoadingServiceProjectsRef.current = false;
    }
  }, [user?.email, token]);

  const loadProjectRequests = React.useCallback(async () => {
    if (!user?.id && !user?.email) return;
    
    try {
      // Try to fetch from backend first (for cross-device sync)
      const backendResponse = await api.getProjectRequests(token);
      
      if (backendResponse.ok && backendResponse.data?.requests) {
        // Use backend data if available
        const backendRequests = backendResponse.data.requests;
        
        // Filter requests for this user (by userId or email)
        const userRequests = backendRequests.filter((r) => 
          (r.userId && r.userId === user?.id) || 
          (r.userEmail && r.userEmail.toLowerCase() === user?.email?.toLowerCase())
        );
        
        setProjectRequests(userRequests);
        
        // Also sync to local storage for offline support
        await saveItem(StorageKeys.PROJECT_REQUESTS, backendRequests);
      } else {
        // Backend failed - fallback to local storage
    const allRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
    // Filter requests for this user (by userId or email)
    const userRequests = allRequests.filter((r) => 
      (r.userId && r.userId === user?.id) || 
      (r.userEmail && r.userEmail.toLowerCase() === user?.email?.toLowerCase())
    );
    
    setProjectRequests(userRequests);
      }
    } catch (error) {
      // If backend call fails, use local storage as fallback
      if (__DEV__) {
        console.error("[loadProjectRequests] Exception caught, using local storage", error);
      }
      const allRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
      const userRequests = allRequests.filter((r) => 
        (r.userId && r.userId === user?.id) || 
        (r.userEmail && r.userEmail.toLowerCase() === user?.email?.toLowerCase())
      );
      setProjectRequests(userRequests);
    }
  }, [user?.id, user?.email, token]);

  // Removed useEffect - using useFocusEffect instead to prevent re-render loops
  // Initial load will happen when screen is first focused
  
  // Update contact info when user changes
  useEffect(() => {
    if (user?.name) setContactName(user.name);
    if (user?.email) setContactEmail(user.email);
    if (user?.company) setCompany(user.company);
  }, [user?.name, user?.email, user?.company]);
  
  // Project creation modal handlers
  const handleOpenProjectCreation = (serviceType: ServiceType) => {
    setSelectedServiceType(serviceType);
    setCurrentStep(1);
    setShowProjectCreationModal(true);
    // Reset form fields
    setProjectName("");
    setProjectDescription("");
    setProjectGoals("");
    setTargetAudience("");
    setBudgetRange("");
    setTimeline("");
    setContactPhone("");
    setAdditionalNotes("");
  };
  
  // Auto-open project creation modal if route parameter is provided
  useFocusEffect(
    React.useCallback(() => {
      if (route.params?.autoOpenService) {
        handleOpenProjectCreation(route.params.autoOpenService);
        // Clear the parameter after opening to prevent reopening on subsequent focuses
        navigation.setParams({ autoOpenService: undefined });
      }
    }, [route.params?.autoOpenService, navigation, handleOpenProjectCreation])
  );

  const handleCloseProjectCreation = () => {
    setShowProjectCreationModal(false);
    setCurrentStep(1);
    setIsSubmitting(false);
  };
  
  const handleProjectFormNext = () => {
    if (currentStep === 1) {
      // Validate step 1
      if (!projectName.trim() || !projectDescription.trim()) {
        Alert.alert("Missing Information", "Please fill in at least Project Name and Description.");
        return;
      }
      setCurrentStep(2);
    }
  };
  
  const handleProjectFormBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    } else {
      handleCloseProjectCreation();
    }
  };
  
  const handleProjectFormSubmit = async () => {
    // Validate step 2
    if (!contactName.trim() || !contactEmail.trim()) {
      Alert.alert("Missing Information", "Please fill in at least your Name and Email.");
      return;
    }

    if (!contactEmail.includes("@")) {
      Alert.alert("Invalid Email", "Please enter a valid email address.");
      return;
    }

    setIsSubmitting(true);
    Keyboard.dismiss();

    try {
      const requestId = `project-request-${uuid()}`;
      const projectRequest: ProjectRequest = {
        id: requestId,
        serviceType: selectedServiceType,
        projectName: projectName.trim(),
        projectDescription: projectDescription.trim(),
        projectGoals: projectGoals.trim(),
        targetAudience: targetAudience.trim(),
        budgetRange: budgetRange.trim(),
        timeline: timeline.trim(),
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
        company: company.trim(),
        additionalNotes: additionalNotes.trim(),
        status: "pending",
        submittedAt: new Date().toISOString(),
        userId: user?.id,
        userEmail: user?.email
      };

      // Submit to backend first (for cross-device sync)
      const backendResponse = await api.submitProjectRequest(projectRequest, token);
      
      // Save project request to local storage (as fallback/cache)
      const existingRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
      await saveItem(StorageKeys.PROJECT_REQUESTS, [...existingRequests, projectRequest]);

      // Create notification for admin
      const adminNotification: Activity = {
        id: `project-request-${requestId}`,
        type: "Project",
        title: `New ${selectedServiceType} Project Request`,
        description: `${contactName} submitted a ${selectedServiceType} project request: ${projectName}`,
        timestamp: new Date().toISOString(),
        read: false,
        userId: undefined, // Not set so it targets admin by email
        userEmail: "amirxtet@gmail.com", // Admin email
        source: "projects"
      };

      await pushNotification(adminNotification);

      // Add to project history for user
      const historyEntry = {
        id: requestId,
        action: "Project Request Submitted",
        input: {
          serviceType: selectedServiceType,
          projectName: projectName.trim(),
          projectDescription: projectDescription.trim()
        },
        output: {},
        timestamp: new Date().toISOString(),
        summary: `Submitted ${selectedServiceType} project request: ${projectName}`,
        userId: user?.id,
        projectId: requestId
      };

      await appendProjectHistory(historyEntry);
      
      // Send project confirmation email
      try {
        await api.sendProjectConfirmationEmail(
          contactEmail.trim(),
          contactName.trim(),
          projectName.trim(),
          selectedServiceType
        );
      } catch (emailError) {
        if (__DEV__) {
          console.error("Failed to send project confirmation email:", emailError);
        }
        // Don't show error to user - project was submitted successfully
      }
      
      // Reload project requests to show the new one
      await loadProjectRequests();

      Alert.alert(
        "Request Submitted!",
        "Your project request has been submitted successfully. Our team will contact you ASAP to discuss further details and confirm your project.",
        [
          {
            text: "OK",
            onPress: () => {
              handleCloseProjectCreation();
            }
          }
        ]
      );
    } catch (error) {
      if (__DEV__) {
        console.error("Failed to submit project request:", error);
      }
      Alert.alert("Error", "Failed to submit your request. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reload service projects and requests when screen is focused to catch admin updates
  useFocusEffect(
    React.useCallback(() => {
      // Debounce: Don't refresh if we refreshed less than 3 seconds ago
      const now = Date.now();
      if (now - lastServiceProjectsRefreshRef.current < 3000) {
        return;
      }
      lastServiceProjectsRefreshRef.current = now;
      loadServiceProjects();
      loadProjectRequests();
    }, [loadServiceProjects, loadProjectRequests])
  );

  // Convert project requests to Project objects for display
  const requestProjects = useMemo<Project[]>(() => {
    return projectRequests
      .map((request): Project | null => {
        if (request.status === "confirmed" && request.projectId) {
          // Confirmed requests become active projects (already in userServiceProjects via service assignments)
          // Don't duplicate - they're already shown as service projects with "In Progress" status
          return null;
        } else if (request.status === "declined") {
          // Declined requests show as declined projects
          return {
            id: request.id,
            name: request.projectName,
            status: "Declined" as const,
            progress: 0,
            dueDate: request.declinedAt || request.submittedAt,
            description: "Thank you for your interest! Unfortunately, we're unable to proceed with this project at this time. We hope to work with you in the future!",
            tickets: [],
            files: []
          };
        } else {
          // Pending requests show as pending projects
          return {
            id: request.id,
            name: request.projectName,
            status: "Pending" as const,
            progress: 0,
            dueDate: request.submittedAt,
            description: `Your ${request.serviceType} project request is pending review. Our team will contact you ASAP to discuss further details.`,
            tickets: [],
            files: []
          };
        }
      })
      .filter((p): p is Project => p !== null && p !== undefined);
  }, [projectRequests]);

  // Combine all project sources: user service projects, request projects, and dashboard projects
  const allProjects = useMemo<Project[]>(() => {
    const combined = [...userServiceProjects, ...requestProjects, ...projects];
    if (__DEV__) {
      console.log('[ProjectsScreen] iOS - allProjects computed:', {
        userServiceProjectsCount: userServiceProjects.length,
        requestProjectsCount: requestProjects.length,
        projectsCount: projects.length,
        totalCount: combined.length,
        userServiceProjects: userServiceProjects.map(p => ({ id: p.id, name: p.name, status: p.status })),
        allProjectIds: combined.map(p => p.id),
        selectedProjectId: selectedProjectId
      });
    }
    return combined;
  }, [userServiceProjects, requestProjects, projects]); // Removed selectedProjectId from dependencies to prevent re-render loop

  // Set initial selected project when projects load
  useEffect(() => {
    if (allProjects.length > 0) {
      // If no project is selected, or selected project doesn't exist in allProjects, select the first one
      if (!selectedProjectId || !allProjects.find(p => p.id === selectedProjectId)) {
        const firstProject = allProjects[0];
        if (firstProject) {
          if (__DEV__) {
            console.log('[ProjectsScreen] iOS - Setting initial selected project:', {
              projectId: firstProject.id,
              projectName: firstProject.name,
              allProjectsCount: allProjects.length,
              previousSelectedId: selectedProjectId
            });
          }
          setSelectedProjectId(firstProject.id);
        }
      }
    }
  }, [allProjects, selectedProjectId]);

  const selectedProject = useMemo<Project | undefined>(
    () => allProjects.find((project) => project.id === selectedProjectId),
    [allProjects, selectedProjectId]
  );

  // Load project history on mount and when user changes
  useEffect(() => {
    loadProjectHistory().catch((error) => {
      if (__DEV__) {
        console.warn("Project history load failed", error);
      }
    });
  }, [loadProjectHistory, user?.id]);

  // Get full project history for tabs (includes hidden entries for data)
  // Load directly from storage to get all entries including hidden ones
  const [fullProjectHistory, setFullProjectHistory] = useState<ProjectHistoryItem[]>([]);
  
  useEffect(() => {
    const loadFullHistory = async () => {
      // Load directly from storage to get ALL entries (including hidden ones) for Projects page tabs
      // This ensures tickets, files, and invoices are always available in tabs
      // Also reload when projectHistory changes to pick up newly added entries
      const allStoredHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
      const userId = user?.id;
      if (userId) {
        // Convert both to strings for comparison to handle type mismatches (string vs number)
        const userIdStr = String(userId);
        const filtered = allStoredHistory.filter((item) => !item.userId || String(item.userId) === userIdStr);
        setFullProjectHistory(filtered);
      } else {
        const filtered = allStoredHistory.filter((item) => !item.userId);
        setFullProjectHistory(filtered);
      }
    };
    loadFullHistory();
  }, [user?.id, cacheVersion, projectHistory]); // Add projectHistory dependency to reload when new entries are added


  // This effect is redundant now - removed to avoid conflicts with the allProjects effect above
  // useEffect(() => {
  //   if (!selectedProjectId && projects.length > 0) {
  //     setSelectedProjectId(projects[0].id);
  //   }
  // }, [projects, selectedProjectId]);

  const projectInvoices = useMemo(() => {
    const fromInvoices = invoices.filter((invoice) => invoice.projectId === selectedProjectId || invoice.projectId === "manual");
    // Include invoices from project history (sent + received) but skip ones cleared via hiddenFromHistory
    const fromHistory = fullProjectHistory
      .filter((entry) => {
        const matchesProject = entry.projectId === selectedProjectId;
        const isInvoiceAction = entry.action === "Invoice Uploaded by Admin" || entry.action === "Invoice/Receipt Uploaded";
        return matchesProject && isInvoiceAction && !entry.hiddenFromHistory;
      })
      .map((entry) => ({
        id: entry.id,
        title: entry.input.title || "Invoice",
        amount: parseFloat(entry.input.amount || "0") || 0,
        currency: "USD",
        issuedOn: entry.timestamp,
        projectId: entry.projectId || "",
        dueOn: entry.timestamp,
        status: "Sent" as const,
        paymentMethod: "Whish Money" as const,
        historyEntry: entry
      }));

    // Remove duplicates based on id (prefer history entries over invoice entries if same id)
    const allInvoices = [...fromHistory, ...fromInvoices]; // History first so they take precedence
    const uniqueInvoices = Array.from(
      new Map(allInvoices.map((invoice) => [invoice.id, invoice])).values()
    );
    return uniqueInvoices;
  }, [invoices, selectedProjectId, fullProjectHistory]);

  // Get tickets from project and project history (user submissions + admin replies)
  const projectTickets = useMemo(() => {
    const fromProject = (selectedProject?.tickets || []).map((ticket) => ({
      ...ticket,
      projectId: selectedProjectId || undefined
    }));
    
    // Get tickets from project history (user submissions) - use fullProjectHistory to include hidden entries
    const ticketsFromHistory = fullProjectHistory
      .filter((entry) => {
        const matchesProject = entry.projectId === selectedProjectId;
        const isTicketAction = entry.action === "Ticket Submitted";
        const isVisible = !entry.hiddenFromHistory;
        return matchesProject && isTicketAction && isVisible;
      })
      .map((entry) => ({
        id: entry.id,
        subject: entry.input.subject || "No subject",
        message: entry.input.message || entry.summary || "No message",
        status: "Open" as const,
        updatedAt: entry.timestamp,
        projectId: entry.projectId || selectedProjectId || undefined,
        userId: entry.userId,
        replies: [] as TicketReply[]
      }));
    
    // Get admin replies from project history - use fullProjectHistory to include hidden entries
    const adminRepliesFromHistory = fullProjectHistory
      .filter((entry) => {
        const matchesProject = entry.projectId === selectedProjectId;
        const isReplyAction = entry.action === "Ticket Reply from Admin";
        return matchesProject && isReplyAction;
      })
      .map((entry) => ({
        id: entry.id,
        ticketId: entry.input.ticketId || "",
        message: entry.input.message || "",
        senderId: "admin",
        senderName: "Admin",
        senderRole: "admin" as const,
        timestamp: entry.timestamp
      }));
    
    // Get user replies from project history - use fullProjectHistory to include hidden entries
    const userRepliesFromHistory = fullProjectHistory
      .filter((entry) => {
        const matchesProject = entry.projectId === selectedProjectId;
        const isReplyAction = entry.action === "Ticket Reply from User";
        return matchesProject && isReplyAction;
      })
      .map((entry) => ({
        id: entry.id,
        ticketId: entry.input.ticketId || "",
        message: entry.input.message || "",
        senderId: user?.id || "user",
        senderName: user?.name || "You",
        senderRole: "client" as const,
        timestamp: entry.timestamp
      }));
    
    // Combine all replies
    const repliesFromHistory = [...adminRepliesFromHistory, ...userRepliesFromHistory];
    
    // Combine all tickets
    const allTickets = [...fromProject, ...ticketsFromHistory];
    
    // Check for ticket closures in project history and update ticket status - use fullProjectHistory to include hidden entries
    // Handle both user and admin closures
    const ticketClosures = fullProjectHistory.filter((entry) => {
      const matchesProject = entry.projectId === selectedProjectId;
      const isClosureAction = entry.action === "Ticket Closed by User" || entry.action === "Ticket Closed by Admin";
      return matchesProject && isClosureAction;
    });
    
    // Update ticket status for closed tickets
    ticketClosures.forEach((closure) => {
      const ticketId = closure.input.ticketId || "";
      if (!ticketId) return;
      
      // Try multiple matching strategies to find the ticket
      let ticket = allTickets.find((t) => t.id === ticketId);
      
      if (!ticket) {
        // Try matching by base ID (removing suffixes)
        const closureBaseId = ticketId.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-close-")[0].trim();
        ticket = allTickets.find((t) => {
          const ticketBaseId = t.id.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-close-")[0].trim();
          return ticketBaseId === closureBaseId || t.id.startsWith(closureBaseId) || closureBaseId.startsWith(ticketBaseId);
        });
      }
      
      if (!ticket) {
        // Try reverse matching
        ticket = allTickets.find((t) => {
          const ticketBaseId = t.id.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-close-")[0].trim();
          const closureBaseId = ticketId.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-close-")[0].trim();
          return ticketId.includes(t.id) || t.id.includes(ticketId) || ticketBaseId.includes(closureBaseId) || closureBaseId.includes(ticketBaseId);
        });
      }
      
      if (ticket) {
        ticket.status = "Resolved";
        // Update ticket's updatedAt to the closure timestamp
        if (new Date(closure.timestamp) > new Date(ticket.updatedAt)) {
          ticket.updatedAt = closure.timestamp;
        }
      } else {
        // Check if the corresponding ticket submission is hidden (don't warn if it's hidden)
        const baseTicketId = ticketId.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-close-")[0].trim();
        const correspondingTicketSubmission = fullProjectHistory.find((entry) => {
          if (entry.action !== "Ticket Submitted") return false;
          const entryBaseId = entry.id.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-close-")[0].trim();
          return entryBaseId === baseTicketId;
        });
        
        // Only warn if the ticket submission is NOT hidden (it should be visible but we can't find it)
        if (!correspondingTicketSubmission || !correspondingTicketSubmission.hiddenFromHistory) {
        // Debug: log when we can't match a closure to a ticket
        if (__DEV__) {
          console.warn("Could not match closure to ticket:", {
            closureId: closure.id,
            closureTicketId: ticketId,
            availableTicketIds: allTickets.map((t) => t.id)
          });
        }
        }
      }
    });
    
    // Attach replies to their tickets
    // Match replies to tickets by ticketId (exact match or partial match)
    repliesFromHistory.forEach((reply) => {
      if (!reply.ticketId) return; // Skip if no ticketId
      
      // Try to find ticket by exact ticketId match first
      let ticket = allTickets.find((t) => t.id === reply.ticketId);
      
      // If not found, try matching by extracting the base ticket ID from reply's ticketId
      // (e.g., if reply.ticketId is "ticket-123-reply-456", try to match "ticket-123")
      if (!ticket) {
        // Try removing common suffixes
        const baseTicketId = reply.ticketId
          .split("-reply-")[0]
          .split("-admin-")[0]
          .split("-file-")[0]
          .trim();
        ticket = allTickets.find((t) => {
          const ticketBaseId = t.id.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].trim();
          return t.id === baseTicketId || ticketBaseId === baseTicketId || t.id.startsWith(baseTicketId) || baseTicketId.startsWith(ticketBaseId);
        });
      }
      
      // If still not found, try matching by checking if ticketId contains the ticket id or vice versa
      if (!ticket) {
        ticket = allTickets.find((t) => {
          const ticketBaseId = t.id.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].trim();
          const replyBaseId = reply.ticketId.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].trim();
          return reply.ticketId.includes(t.id) || 
                 t.id.includes(reply.ticketId) ||
                 replyBaseId.includes(ticketBaseId) ||
                 ticketBaseId.includes(replyBaseId);
        });
      }
      
      if (ticket) {
        if (!ticket.replies) {
          ticket.replies = [];
        }
        // Check if reply already exists to avoid duplicates
        const replyExists = ticket.replies.some((r) => r.id === reply.id);
        if (!replyExists) {
          ticket.replies.push(reply);
          // Update ticket's updatedAt to the latest reply timestamp
          if (new Date(reply.timestamp) > new Date(ticket.updatedAt)) {
            ticket.updatedAt = reply.timestamp;
          }
        }
      } else {
        // Debug: log when we can't match a reply to a ticket
        if (__DEV__) {
          console.warn("Could not match reply to ticket:", {
            replyId: reply.id,
            replyTicketId: reply.ticketId,
            availableTicketIds: allTickets.map((t) => t.id)
          });
        }
      }
    });
    
    // Remove duplicates based on id (prefer history entries over project tickets if same id)
    const uniqueTickets = Array.from(
      new Map(allTickets.map((ticket) => [ticket.id, ticket])).values()
    );
    
    return uniqueTickets.sort((a, b) => 
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [selectedProject, selectedProjectId, fullProjectHistory, user, ticketUpdateTrigger]);

  // Restore selected ticket/invoice after projectTickets/projectInvoices are computed
  useEffect(() => {
    const restoreSelectedItems = async () => {
      try {
        const key = getUserProjectsUIStateKey(user?.email);
        const stored = await getItem<ProjectsUIState>(key);
        if (stored) {
          if (stored.selectedTicketId && projectTickets.length > 0) {
            const ticket = projectTickets.find((t) => t.id === stored.selectedTicketId);
            if (ticket) setSelectedTicket(ticket);
          }
          if (stored.selectedInvoiceId && projectInvoices.length > 0) {
            const invoice = projectInvoices.find((inv) => inv.id === stored.selectedInvoiceId);
            if (invoice) setSelectedInvoice(invoice);
          }
        }
      } catch (error) {
        // Ignore errors
      }
    };
    if (user?.email && (projectTickets.length > 0 || projectInvoices.length > 0)) {
      restoreSelectedItems().catch(() => undefined);
    }
  }, [projectTickets, projectInvoices, user?.email]);

  // Handle navigation from ProfileScreen notifications (after projectTickets/projectInvoices are available)
  useFocusEffect(
    React.useCallback(() => {
      const params = route.params as any;
      if (params?.projectId || params?.tab || params?.ticketId || params?.invoiceId) {
        // Set project if provided
        if (params.projectId) {
          setSelectedProjectId(params.projectId);
        }
        
        // Set tab if provided
        if (params.tab) {
          setActiveTab(params.tab as ProjectTab);
        }
        
        // Handle ticket selection after a short delay to allow tab switch
        if (params.ticketId && params.tab === "tickets") {
          setTimeout(() => {
            const ticket = projectTickets.find((t) => t.id === params.ticketId);
            if (ticket) {
              setSelectedTicket(ticket);
            }
          }, 200);
        }
        
        // Handle invoice selection after a short delay to allow tab switch
        if (params.invoiceId && params.tab === "invoices") {
          setTimeout(() => {
            const invoice = projectInvoices.find((i) => i.id === params.invoiceId);
            if (invoice) {
              setSelectedInvoice(invoice);
            }
          }, 200);
        }
        
        // Clear params after handling
        navigation.setParams({
          projectId: undefined,
          tab: undefined,
          ticketId: undefined,
          invoiceId: undefined
        } as any);
      }
    }, [route.params, navigation, projectTickets, projectInvoices])
  );

  // Update selected ticket when projectTickets changes to ensure it has latest data
  useEffect(() => {
    if (selectedTicket) {
      const updatedTicket = projectTickets.find((t) => t.id === selectedTicket.id);
      if (updatedTicket) {
        setSelectedTicket(updatedTicket);
      }
    }
  }, [projectTickets]);

  // Force Android to recalculate shadows when tab changes
  useLayoutEffect(() => {
    if (Platform.OS === "android") {
      // Force a layout recalculation by triggering a re-render
      requestAnimationFrame(() => {
        // This ensures shadows are recalculated immediately
      });
    }
  }, [activeTab]);

  // Get files from project and project history (admin uploads)
  const projectFiles = useMemo(() => {
    const fromProject = (selectedProject?.files || []).map((file) => ({
      id: file.id,
      name: file.name,
      url: file.url || "",
      uploadedAt: file.uploadedAt,
      historyEntry: null // Project files don't have history entries
    }));
    // Also include files from project history (both sent and received) - respect hiddenFromHistory
    const fromHistory = fullProjectHistory
      .filter((entry) => {
        // Check if entry matches the selected project
        const matchesProject = entry.projectId === selectedProjectId;
        // Check if it's a file upload action (sent or received)
        const isFileAction = entry.action === "File Uploaded by Admin" || entry.action === "File Uploaded";
        // Check if it has file data (fileUri must be a non-empty string)
        const hasFileData = entry.input?.fileName && entry.input?.fileUri && entry.input.fileUri.trim().length > 0;
        return matchesProject && isFileAction && hasFileData && !entry.hiddenFromHistory;
      })
      .map((entry) => ({
        id: entry.id,
        name: entry.input.fileName || "File",
        url: entry.input.fileUri || entry.input?.fileUri || "",
        uploadedAt: entry.timestamp,
        historyEntry: entry // Store history entry for badge logic
      }));
    // Remove duplicates based on id (prefer history entries over project files if same id)
    const allFiles = [...fromHistory, ...fromProject]; // History first so they take precedence
    const uniqueFiles = Array.from(
      new Map(allFiles.map((file) => [file.id, file])).values()
    );
    return uniqueFiles;
  }, [selectedProject, selectedProjectId, fullProjectHistory]);

  const handleDownloadFile = async (url: string, fileName: string) => {
    if (!url) {
      Alert.alert("Download Failed", "File URL is not available.");
      return;
    }

    try {
      // For web, fetch with auth headers and create blob URL
      if (Platform.OS === "web") {
        const headers: HeadersInit = {};
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        
        // If URL is relative, prepend backend URL
        let fileUrl = url;
        if (fileUrl.startsWith("/uploads/")) {
          const { MAIN_BACKEND_URL } = require("../config/api");
          fileUrl = `${MAIN_BACKEND_URL}${fileUrl}`;
        }
        
        const response = await fetch(fileUrl, { headers });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        
        const doc = typeof document !== "undefined" ? document : null;
        if (doc) {
          const link = doc.createElement("a");
          link.href = blobUrl;
          link.download = fileName;
          doc.body.appendChild(link);
          link.click();
          doc.body.removeChild(link);
          URL.revokeObjectURL(blobUrl);
          Alert.alert("Download Started", `Downloading ${fileName}...`);
          return;
        }
        return;
      }

      // For mobile, download and share
      let fileUri = url;
      
      // If URL is relative (starts with /uploads/), prepend backend URL
      if (fileUri.startsWith("/uploads/")) {
        const { MAIN_BACKEND_URL } = require("../config/api");
        fileUri = `${MAIN_BACKEND_URL}${fileUri}`;
      }
      
      // Check if it's a local file URI (file://) or remote URL
      if (fileUri.startsWith("file://")) {
        // Local file - use sharing
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(fileUri, {
            dialogTitle: `Download ${fileName}`,
            mimeType: "*/*"
          });
        } else {
          Alert.alert("Download", `File: ${fileName}\nPath: ${fileUri}`);
        }
      } else {
        // Remote URL - fetch with auth headers, then save and share
        const fileExtension = fileName.split(".").pop() || "bin";
        const downloadPath = `${FileSystem.cacheDirectory}${fileName}`;
        
        // Fetch file with authentication headers
        const headers: HeadersInit = {};
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        
        const response = await fetch(fileUri, { headers });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        // Convert response to base64 (cross-platform compatible)
        const arrayBuffer = await response.arrayBuffer();
        const uint8Array = new Uint8Array(arrayBuffer);
        
        // Convert Uint8Array to base64 string (works on both web and native)
        let binary = '';
        for (let i = 0; i < uint8Array.length; i++) {
          binary += String.fromCharCode(uint8Array[i]);
        }
        
        // Use btoa on web, manual base64 encoding on native
        let base64: string;
        if (Platform.OS === 'web' && typeof btoa !== 'undefined') {
          base64 = btoa(binary);
        } else {
          // Manual base64 encoding for React Native
          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
          base64 = '';
          for (let i = 0; i < binary.length; i += 3) {
            const a = binary.charCodeAt(i);
            const b = i + 1 < binary.length ? binary.charCodeAt(i + 1) : 0;
            const c = i + 2 < binary.length ? binary.charCodeAt(i + 2) : 0;
            const bitmap = (a << 16) | (b << 8) | c;
            base64 += chars.charAt((bitmap >> 18) & 63);
            base64 += chars.charAt((bitmap >> 12) & 63);
            base64 += i + 1 < binary.length ? chars.charAt((bitmap >> 6) & 63) : '=';
            base64 += i + 2 < binary.length ? chars.charAt(bitmap & 63) : '=';
          }
        }
        
        // Write base64 to file
        await FileSystem.writeAsStringAsync(downloadPath, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        
        // Share the downloaded file
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(downloadPath, {
            dialogTitle: `Download ${fileName}`,
            mimeType: "*/*"
          });
        } else {
          // Try to save to media library if it's an image
          if (["jpg", "jpeg", "png", "gif", "webp"].includes(fileExtension.toLowerCase())) {
            const { status } = await MediaLibrary.requestPermissionsAsync();
            if (status === "granted") {
              await MediaLibrary.createAssetAsync(downloadPath);
              Alert.alert("Saved", `${fileName} saved to your photo library.`);
            } else {
              Alert.alert("Permission Needed", "Please grant photo library access to save the file.");
            }
          } else {
            Alert.alert("Download", `File downloaded: ${fileName}`);
          }
        }
        
        // Clean up after a delay
        setTimeout(() => {
          FileSystem.deleteAsync(downloadPath, { idempotent: true }).catch(() => undefined);
        }, 5000);
      }
    } catch (error) {
      if (__DEV__) {
        console.warn("Download error", error);
      }
      Alert.alert("Download Failed", "Unable to download the file. Please try again.");
    }
  };

  const handleDownloadInvoice = async (invoice: typeof projectInvoices[0]) => {
    // Check if invoice has a URL from project history
    // Use fullProjectHistory to include data entries (tickets, files, invoices)
    const historyEntry = fullProjectHistory.find((entry) => entry.id === invoice.id);
    
    // Check multiple possible URL locations
    const invoiceUrl = historyEntry?.input.uri || historyEntry?.input?.fileUri || historyEntry?.input?.file?.uri;
    
    if (invoiceUrl) {
      // Extract file extension from URL if available
      let fileName = invoice.title || "invoice";
      const urlMatch = invoiceUrl.match(/\.([^.?#]+)(?:[?#]|$)/);
      if (urlMatch && !fileName.includes('.')) {
        fileName = `${fileName}.${urlMatch[1]}`;
      }
      
      await handleDownloadFile(invoiceUrl, fileName);
    } else {
      // For regular invoices without file, just show details
      Alert.alert("Invoice Details", `${invoice.title}\nAmount: $${invoice.amount}\nStatus: ${invoice.status}`);
    }
  };

  const handleViewTicket = (ticket: Ticket) => {
    setSelectedTicket(ticket);
    setTicketReplyMessage("");
  };

  const handleReplyToTicket = async () => {
    if (!selectedTicket || !ticketReplyMessage.trim()) {
      Alert.alert("Missing reply", "Please enter a reply message.");
      return;
    }
    
    // Add user reply to project history
    const replyHistoryEntry: ProjectHistoryItem = {
      id: `ticket-user-reply-${Date.now()}`,
      action: "Ticket Reply from User",
      input: {
        ticketId: selectedTicket.id,
        subject: selectedTicket.subject,
        message: ticketReplyMessage,
        originalMessage: selectedTicket.message
      },
      output: {},
      timestamp: new Date().toISOString(),
      summary: `User replied to ticket: ${selectedTicket.subject}`,
      userId: user?.id,
      projectId: selectedTicket.projectId || selectedProjectId || ""
    };
    await appendProjectHistory(replyHistoryEntry);
    
    // Refresh project history to get updated tickets
    await loadProjectHistory();
    
    // Update selected ticket with the new reply immediately
    const newReply: TicketReply = {
      id: replyHistoryEntry.id,
      ticketId: selectedTicket.id,
      message: ticketReplyMessage,
      senderId: user?.id || "user",
      senderName: user?.name || "You",
      senderRole: "client",
      timestamp: replyHistoryEntry.timestamp
    };
    
    setSelectedTicket({
      ...selectedTicket,
      replies: [...(selectedTicket.replies || []), newReply],
      updatedAt: replyHistoryEntry.timestamp
    });
    
    Alert.alert("Reply sent", "Your reply has been sent to admin.");
    setTicketReplyMessage("");
  };

  const handleCloseTicket = async (ticket: Ticket) => {
    // Confirm before closing
    Alert.alert(
      "Close Ticket",
      "Are you sure you want to close this ticket?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Close",
          style: "destructive",
          onPress: async () => {
            // Extract base ticket ID (remove any suffixes that might have been added)
            const baseTicketId = ticket.id.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-close-")[0].trim();
            
            // Add to project history to track ticket closure
            const closeHistoryEntry: ProjectHistoryItem = {
              id: `ticket-close-${Date.now()}`,
              action: "Ticket Closed by User",
              input: {
                ticketId: baseTicketId, // Use base ticket ID to ensure matching works
                subject: ticket.subject,
                previousStatus: ticket.status
              },
              output: {
                newStatus: "Resolved"
              },
              timestamp: new Date().toISOString(),
              summary: `User closed ticket: ${ticket.subject}`,
              userId: user?.id,
              projectId: ticket.projectId || selectedProjectId || ""
            };
            await appendProjectHistory(closeHistoryEntry);
            
            // Refresh project history to get the updated closure entry
            await loadProjectHistory();
            
            // Refresh fullProjectHistory to include the closure entry
            const allStoredHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
            const userId = user?.id;
            let updatedFullHistory: ProjectHistoryItem[];
            if (userId) {
              updatedFullHistory = allStoredHistory.filter((item) => !item.userId || item.userId === userId);
            } else {
              updatedFullHistory = allStoredHistory.filter((item) => !item.userId);
            }
            setFullProjectHistory(updatedFullHistory);
            
            // Trigger ticket list recalculation
            setTicketUpdateTrigger((prev) => prev + 1);
            
            // Update selected ticket status immediately
            if (selectedTicket && selectedTicket.id === ticket.id) {
              setSelectedTicket({
                ...selectedTicket,
                status: "Resolved",
                updatedAt: closeHistoryEntry.timestamp
              });
            }
            
            // Force a small delay to ensure state updates propagate, then show alert
            setTimeout(() => {
              Alert.alert("Ticket Closed", "This ticket has been marked as resolved.");
            }, 100);
          }
        }
      ]
    );
  };

  const handleMarkPaid = () => {
    if (!selectedInvoice) {
      return;
    }
    if (!receiptUrl.trim()) {
      Alert.alert("Missing receipt", "Please provide a receipt URL or note.");
      return;
    }
    selectedInvoice.status = "Paid";
    selectedInvoice.receiptUrl = receiptUrl;
    setReceiptUrl("");
    Alert.alert("Invoice updated", "Receipt stored in the project timeline.");
  };

  const handleSubmitTicket = async () => {
    if (!newTicketSubject.trim() || !newTicketMessage.trim()) {
      Alert.alert("Missing info", "Please fill both subject and message.");
      return;
    }
    if (!selectedProjectId) {
      Alert.alert("No project", "Please select a project first.");
      return;
    }
    
    // Save to project history first (for immediate UI update)
    const ticketId = `ticket-${uuid()}`;
    const historyEntry: ProjectHistoryItem = {
      id: ticketId,
      action: "Ticket Submitted",
      input: {
        subject: newTicketSubject,
        message: newTicketMessage,
        project: selectedProject?.name || ""
      },
      output: {},
      timestamp: new Date().toISOString(),
      summary: `Submitted ticket: ${newTicketSubject}`,
      userId: user?.id,
      projectId: selectedProjectId
    };
    await appendProjectHistory(historyEntry);
    
    // Reset form
    setNewTicketSubject("");
    setNewTicketMessage("");
    setShowNewTicketForm(false);
    
    // Submit to backend API (in background, don't block UI)
    if (token) {
      api.postTicket(token, {
        projectId: selectedProjectId,
        subject: newTicketSubject,
        message: newTicketMessage
      }).then((response) => {
        if (!response?.ok) {
          Alert.alert(
            "Sync Warning",
            "Your ticket was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
            [{ text: "OK" }]
          );
        }
      }).catch((error) => {
        if (__DEV__) {
          console.warn("Failed to submit ticket to backend:", error);
        }
        Alert.alert(
          "Sync Warning",
          "Your ticket was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
          [{ text: "OK" }]
        );
      });
    }
    
    Alert.alert("Ticket submitted", "Your ticket has been submitted. Admin will reply soon.");
  };

  const handleSelectFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: false,
        type: "*/*",
        copyToCacheDirectory: true
      });

      if ("canceled" in result) {
        if (result.canceled || !result.assets?.length) {
          return;
        }
        const asset = result.assets[0];
        const name = asset?.name ?? "Selected File";
        const uri = asset?.uri ?? null;
        
        // Security: Validate file type
        if (!validateFileType(name, ALLOWED_FILE_EXTENSIONS)) {
          Alert.alert(
            "Invalid File Type",
            `Only the following file types are allowed: ${ALLOWED_FILE_EXTENSIONS.join(', ')}`,
            [{ text: "OK" }]
          );
          return;
        }
        
        if (uri) {
          // Copy file to persistent storage
          const persistentUri = await copyFileToPersistentStorage(uri, name);
          setFileUploadName(name);
          setFileUploadUri(persistentUri);
        } else {
          setFileUploadName(name);
          setFileUploadUri(null);
        }
      }
    } catch (error) {
      Alert.alert("Error", "Failed to pick file. Please try again.");
    }
  };

  const handleSelectInvoice = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: false,
        type: "*/*",
        copyToCacheDirectory: true
      });

      if ("canceled" in result) {
        if (result.canceled || !result.assets?.length) {
          return;
        }
        const asset = result.assets[0];
        const name = asset?.name ?? `invoice_${Date.now()}`;
        const uri = asset?.uri ?? null;
        
        // Security: Validate file type
        if (!validateFileType(name, ALLOWED_INVOICE_EXTENSIONS)) {
          Alert.alert(
            "Invalid File Type",
            `Only the following file types are allowed: ${ALLOWED_INVOICE_EXTENSIONS.join(', ')}`,
            [{ text: "OK" }]
          );
          return;
        }
        
        if (uri) {
          // Copy file to persistent storage
          const persistentUri = await copyFileToPersistentStorage(uri, name);
          setInvoiceUploadUri(persistentUri);
          if (!invoiceUploadTitle.trim() && name) {
            setInvoiceUploadTitle(name);
          }
        } else {
          setInvoiceUploadUri(null);
        }
      }
    } catch (error) {
      Alert.alert("Error", "Failed to pick invoice/receipt. Please try again.");
    }
  };

  const handleUploadFile = async () => {
    if (!fileUploadName.trim() || !fileUploadUri) {
      Alert.alert("Missing info", "Please select a file.");
      return;
    }
    if (!selectedProjectId) {
      Alert.alert("No project", "Please select a project first.");
      return;
    }
    
    // Security: Validate file type
    if (!validateFileType(fileUploadName, ALLOWED_FILE_EXTENSIONS)) {
      Alert.alert(
        "Invalid File Type",
        `Only the following file types are allowed: ${ALLOWED_FILE_EXTENSIONS.join(', ')}`,
        [{ text: "OK" }]
      );
      return;
    }
    
    // Security: Check file size before upload
    try {
      const fileInfo = await FileSystem.getInfoAsync(fileUploadUri);
      if (fileInfo.exists && fileInfo.size !== undefined) {
        const maxSize = isImageFile(fileUploadName) ? MAX_IMAGE_SIZE : MAX_DOCUMENT_SIZE;
        if (fileInfo.size > maxSize) {
          const maxSizeMB = maxSize / (1024 * 1024);
          Alert.alert(
            "File Too Large",
            `Please use a file smaller than ${maxSizeMB}MB.\n\nYour file size: ${formatFileSize(fileInfo.size)}`,
            [{ text: "OK" }]
          );
          return;
        }
      }
    } catch (sizeError) {
      // If size check fails, still proceed (file might be valid)
      if (__DEV__) {
        console.warn("Failed to check file size:", sizeError);
      }
    }
    
    // Save to project history first (for immediate UI update)
    const historyEntry: ProjectHistoryItem = {
      id: `file-upload-${Date.now()}`,
      action: "File Uploaded",
      input: {
        fileName: fileUploadName,
        fileUri: fileUploadUri,
        project: selectedProject?.name || ""
      },
      output: {},
      timestamp: new Date().toISOString(),
      summary: `Uploaded file: ${fileUploadName}`,
      userId: user?.id,
      projectId: selectedProjectId
    };
    await appendProjectHistory(historyEntry);
    
    // Mark as recent upload to prevent immediate reload
    recentUploadRef.current = { timestamp: Date.now(), entryId: historyEntry.id };
    
    // Reset form
    setFileUploadName("");
    setFileUploadUri(null);
    setShowFileUploadForm(false);
    
    // Upload to backend API (in background, don't block UI)
    if (token) {
      // Read file as base64
      try {
        const fileBase64 = await FileSystem.readAsStringAsync(fileUploadUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        
        api.uploadFile(token, selectedProjectId, {
          fileName: fileUploadName,
          fileData: fileBase64,
          fileUri: fileUploadUri // Keep URI as fallback
        }).then(async (response) => {
          // Check if response indicates success (has data and ok is true or undefined but data exists)
          if (response && response.ok !== false && response.data) {
            // Success - file uploaded successfully, UPDATE history with server URL
            if (response.data.url) {
              // Update the history entry with the server URL
              const updatedEntry: ProjectHistoryItem = {
                ...historyEntry,
                input: {
                  ...historyEntry.input,
                  fileUri: response.data.url // Replace local URI with server URL
                }
              };
              await appendProjectHistory(updatedEntry);
            }
            // Update project history entry with server URL
            let serverFileUrl = response.data.url || fileUploadUri;
            if (serverFileUrl.startsWith("/uploads/")) {
              const { MAIN_BACKEND_URL } = require("../config/api");
              serverFileUrl = `${MAIN_BACKEND_URL}${serverFileUrl}`;
            }
            
            // Update the history entry with the server URL
            const updatedEntry: ProjectHistoryItem = {
              ...historyEntry,
              input: {
                ...historyEntry.input,
                fileUri: serverFileUrl,
                uri: serverFileUrl // Also update uri for consistency
              }
            };
            
            // Update local storage
            const allHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
            const updatedHistory = allHistory.map((entry) => {
              if (entry.id === historyEntry.id) {
                return updatedEntry;
              }
              return entry;
            });
            await saveItem(StorageKeys.PROJECT_HISTORY, updatedHistory);
            
            // IMPORTANT: Send updated entry to backend so admin sees the server URL
            await appendProjectHistory(updatedEntry);
          } else if (response && response.ok === false) {
            // Check if it's a token error (403) - don't show alert for token errors if upload might have succeeded
            if (response.status === 403) {
              // Token expired/invalid - file might still be saved locally
              // Don't show alert, just log it (user can retry if needed)
              if (__DEV__) {
                console.warn("File upload token error (file saved locally):", response.message);
              }
            } else {
              // Other errors - show warning
              if (__DEV__) {
                console.warn("File upload failed:", response);
              }
              Alert.alert(
                "Sync Warning",
                response?.message || "Your file was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
                [{ text: "OK" }]
              );
            }
          }
          // If response is undefined or doesn't have ok/data, assume success (no error thrown)
        }).catch((error) => {
          if (__DEV__) {
            console.warn("Failed to upload file to backend:", error);
          }
          // Check if error is a network/timeout issue that might have still succeeded
          const isNetworkError = error.message && (
            error.message.includes('timeout') || 
            error.message.includes('aborted') ||
            error.message.includes('Network request failed') ||
            error.message.includes('Failed to fetch')
          );
          
          // Only show alert for non-network errors (actual server errors)
          if (!isNetworkError) {
            Alert.alert(
              "Sync Warning",
              "Your file was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
              [{ text: "OK" }]
            );
          }
        });
      } catch (readError) {
        if (__DEV__) {
          console.warn("Failed to read file as base64:", readError);
        }
        // Fallback: try uploading with URI only
        api.uploadFile(token, selectedProjectId, {
          fileName: fileUploadName,
          fileUri: fileUploadUri
        }).then((response) => {
          // Check if it's a token error (403) - don't show alert
          if (response && response.ok === false && response.status === 403) {
            // Token expired/invalid - file is saved locally, don't show alert
            if (__DEV__) {
              console.warn("File upload token error (file saved locally):", response.message);
            }
          } else if (response && !response?.ok) {
            // Other errors - show warning
            Alert.alert(
              "Sync Warning",
              response?.message || "Your file was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
              [{ text: "OK" }]
            );
          }
        }).catch((error) => {
          if (__DEV__) {
            console.warn("Failed to upload file to backend:", error);
          }
          // Don't show alert for token errors
          const isTokenError = error.message && (
            error.message.includes('Invalid or expired token') ||
            error.message.includes('403') ||
            error.status === 403
          );
          if (!isTokenError) {
            Alert.alert(
              "Sync Warning",
              "Your file was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
              [{ text: "OK" }]
            );
          }
        });
      }
    }
    
    Alert.alert("File uploaded", "Your file has been uploaded. Admin will review it.");
  };

  const handleUploadInvoice = async () => {
    if (!invoiceUploadTitle.trim() || !invoiceUploadAmount.trim() || !invoiceUploadUri) {
      Alert.alert("Missing info", "Please fill all invoice fields and select an invoice/receipt.");
      return;
    }
    if (!selectedProjectId) {
      Alert.alert("No project", "Please select a project first.");
      return;
    }
    
    // Security: Validate file type
    const invoiceFileName = invoiceUploadUri.split('/').pop() || invoiceUploadTitle;
    if (!validateFileType(invoiceFileName, ALLOWED_INVOICE_EXTENSIONS)) {
      Alert.alert(
        "Invalid File Type",
        `Only the following file types are allowed: ${ALLOWED_INVOICE_EXTENSIONS.join(', ')}`,
        [{ text: "OK" }]
      );
      return;
    }
    
    // Security: Check file size before upload
    try {
      const fileInfo = await FileSystem.getInfoAsync(invoiceUploadUri);
      if (fileInfo.exists && fileInfo.size !== undefined) {
        if (fileInfo.size > MAX_INVOICE_SIZE) {
          const maxSizeMB = MAX_INVOICE_SIZE / (1024 * 1024);
          Alert.alert(
            "File Too Large",
            `Please use an invoice file smaller than ${maxSizeMB}MB.\n\nYour file size: ${formatFileSize(fileInfo.size)}`,
            [{ text: "OK" }]
          );
          return;
        }
      }
    } catch (sizeError) {
      // If size check fails, still proceed (file might be valid)
      if (__DEV__) {
        console.warn("Failed to check invoice file size:", sizeError);
      }
    }
    
    // Save to project history first (for immediate UI update)
    const historyEntry: ProjectHistoryItem = {
      id: `invoice-upload-${Date.now()}`,
      action: "Invoice/Receipt Uploaded",
      input: {
        title: invoiceUploadTitle,
        amount: invoiceUploadAmount,
        uri: invoiceUploadUri,
        project: selectedProject?.name || ""
      },
      output: {},
      timestamp: new Date().toISOString(),
      summary: `Uploaded invoice/receipt: ${invoiceUploadTitle} - $${invoiceUploadAmount}`,
      userId: user?.id,
      projectId: selectedProjectId
    };
    await appendProjectHistory(historyEntry);
    
    // Mark as recent upload to prevent immediate reload
    recentUploadRef.current = { timestamp: Date.now(), entryId: historyEntry.id };
    
    // Reset form
    setInvoiceUploadTitle("");
    setInvoiceUploadAmount("");
    setInvoiceUploadUri(null);
    setShowInvoiceUploadForm(false);
    
    // Upload to backend API (in background, don't block UI)
    if (token) {
      // Read receipt file as base64
      try {
        const receiptBase64 = await FileSystem.readAsStringAsync(invoiceUploadUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        
        api.uploadInvoice(token, {
          projectId: selectedProjectId,
          title: invoiceUploadTitle,
          amount: invoiceUploadAmount,
          receiptData: receiptBase64,
          receiptUri: invoiceUploadUri // Keep URI as fallback
        }).then(async (response) => {
          // Check if response indicates success (has data and ok is true or undefined but data exists)
          if (response && response.ok !== false && response.data) {
            // Success - invoice uploaded successfully
            // Update project history entry with server URL
            let serverReceiptUrl = response.data.receiptUrl || invoiceUploadUri;
            if (serverReceiptUrl.startsWith("/uploads/")) {
              const { MAIN_BACKEND_URL } = require("../config/api");
              serverReceiptUrl = `${MAIN_BACKEND_URL}${serverReceiptUrl}`;
            }
            
            // Update the history entry with the server URL
            const updatedEntry: ProjectHistoryItem = {
              ...historyEntry,
              input: {
                ...historyEntry.input,
                uri: serverReceiptUrl,
                fileUri: serverReceiptUrl // Also update fileUri for consistency
              }
            };
            
            // Update local storage
            const allHistory = await getItem<ProjectHistoryItem[]>(StorageKeys.PROJECT_HISTORY) ?? [];
            const updatedHistory = allHistory.map((entry) => {
              if (entry.id === historyEntry.id) {
                return updatedEntry;
              }
              return entry;
            });
            await saveItem(StorageKeys.PROJECT_HISTORY, updatedHistory);
            
            // IMPORTANT: Send updated entry to backend so admin sees the server URL
            await appendProjectHistory(updatedEntry);
          } else if (response && response.ok === false) {
            // Check if it's a token error (403) - don't show alert for token errors if upload might have succeeded
            if (response.status === 403) {
              // Token expired/invalid - invoice might still be saved locally
              // Don't show alert, just log it (user can retry if needed)
              if (__DEV__) {
                console.warn("Invoice upload token error (invoice saved locally):", response.message);
              }
            } else {
              // Other errors - show warning
              if (__DEV__) {
                console.warn("Invoice upload failed:", response);
              }
              Alert.alert(
                "Sync Warning",
                response?.message || "Your invoice was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
                [{ text: "OK" }]
              );
            }
          }
          // If response is undefined or doesn't have ok/data, assume success (no error thrown)
        }).catch((error) => {
          if (__DEV__) {
            console.warn("Failed to upload invoice to backend:", error);
          }
          // Check if error is a network/timeout issue that might have still succeeded
          const isNetworkError = error.message && (
            error.message.includes('timeout') || 
            error.message.includes('aborted') ||
            error.message.includes('Network request failed') ||
            error.message.includes('Failed to fetch')
          );
          
          // Check if it's a token error (403)
          const isTokenError = error.message && (
            error.message.includes('Invalid or expired token') ||
            error.message.includes('403') ||
            error.status === 403
          );
          
          // Only show alert for non-network errors and non-token errors (actual server errors)
          if (!isNetworkError && !isTokenError) {
            Alert.alert(
              "Sync Warning",
              "Your invoice was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
              [{ text: "OK" }]
            );
          }
        });
      } catch (readError) {
        if (__DEV__) {
          console.warn("Failed to read receipt file as base64:", readError);
        }
        // Fallback: try uploading with URI only
        api.uploadInvoice(token, {
          projectId: selectedProjectId,
          title: invoiceUploadTitle,
          amount: invoiceUploadAmount,
          receiptUri: invoiceUploadUri
        }).then((response) => {
          // Check if it's a token error (403) - don't show alert
          if (response && response.ok === false && response.status === 403) {
            // Token expired/invalid - invoice is saved locally, don't show alert
            if (__DEV__) {
              console.warn("Invoice upload token error (invoice saved locally):", response.message);
            }
          } else if (response && !response?.ok) {
            // Other errors - show warning
            Alert.alert(
              "Sync Warning",
              response?.message || "Your invoice was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
              [{ text: "OK" }]
            );
          }
        }).catch((error) => {
          if (__DEV__) {
            console.warn("Failed to upload invoice to backend:", error);
          }
          // Don't show alert for token errors
          const isTokenError = error.message && (
            error.message.includes('Invalid or expired token') ||
            error.message.includes('403') ||
            error.status === 403
          );
          if (!isTokenError) {
            Alert.alert(
              "Sync Warning",
              "Your invoice was saved locally but failed to sync to the server. Please check your internet connection and try again later.",
              [{ text: "OK" }]
            );
          }
        });
      }
    }
    
    Alert.alert("Invoice uploaded", "Your invoice/receipt has been uploaded. Admin will review it.");
  };

  return (
    <ScrollView 
      style={styles.container} 
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      onMomentumScrollBegin={() => Keyboard.dismiss()}
    >
      <View style={styles.pageHeader}>
        <View style={styles.headerLeft}>
          <View style={styles.titleRow}>
            <Text style={styles.pageTitle}>Project Tracking</Text>
            {unreadCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.pageSubtitle}>
            {isRefreshing ? "Syncing latest data..." : "Manage progress, tickets, and files"}
          </Text>
        </View>
        <TouchableOpacity style={styles.refreshButton} onPress={refreshAll}>
          <Text style={styles.refreshLabel}>Refresh</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.serviceBoxesContainer}>
        <View style={styles.centeredSectionHeader}>
          <Text style={styles.centeredSectionTitle}>Kick Off a New Build</Text>
        </View>
        <View style={styles.serviceBoxesRow}>
          <View style={{ flex: 1, alignItems: 'center', width: '100%' }}>
            <AnimatedDownArrow visible={!showProjectCreationModal} />
          <View style={[
            showProjectCreationModal && selectedServiceType === "Web App" ? styles.serviceBoxSelected : styles.serviceBox,
            { width: '100%' }
          ]}>
          <RippleButton
            style={[
                styles.serviceBoxInner,
                { width: '100%' }
            ]}
            onPress={() => handleOpenProjectCreation("Web App")}
          >
            <Ionicons name="globe-outline" size={24} color="#00FF00" style={styles.serviceBoxIcon} />
            <Text style={[
              styles.serviceBoxTitle,
              showProjectCreationModal && selectedServiceType === "Web App" && styles.serviceBoxTitleSelected
            ]} numberOfLines={2}>Web App</Text>
          </RippleButton>
          </View>
          </View>
          
          <View style={{ flex: 1, alignItems: 'center', width: '100%' }}>
            <AnimatedDownArrow visible={!showProjectCreationModal} />
          <View style={[
            showProjectCreationModal && selectedServiceType === "Mobile App" ? styles.serviceBoxSelected : styles.serviceBox,
            { width: '100%' }
          ]}>
          <RippleButton
            style={[
                styles.serviceBoxInner,
                { width: '100%' }
            ]}
            onPress={() => handleOpenProjectCreation("Mobile App")}
          >
            <Ionicons name="phone-portrait-outline" size={24} color="#00FF00" style={styles.serviceBoxIcon} />
            <Text style={[
              styles.serviceBoxTitle,
              showProjectCreationModal && selectedServiceType === "Mobile App" && styles.serviceBoxTitleSelected
              ]} numberOfLines={1} adjustsFontSizeToFit={true} minimumFontScale={0.8}>Mobile App</Text>
          </RippleButton>
          </View>
          </View>
          
          <View style={{ flex: 1, alignItems: 'center', width: '100%' }}>
            <AnimatedDownArrow visible={!showProjectCreationModal} />
          <View style={[
            showProjectCreationModal && selectedServiceType === "AI Agent" ? styles.serviceBoxSelected : styles.serviceBox,
            { width: '100%' }
          ]}>
          <RippleButton
            style={[
                styles.serviceBoxInner,
                { width: '100%' }
            ]}
            onPress={() => handleOpenProjectCreation("AI Agent")}
          >
            <Ionicons name="hardware-chip-outline" size={24} color="#00FF00" style={styles.serviceBoxIcon} />
            <Text style={[
              styles.serviceBoxTitle,
              showProjectCreationModal && selectedServiceType === "AI Agent" && styles.serviceBoxTitleSelected
            ]} numberOfLines={2}>AI Agent</Text>
          </RippleButton>
          </View>
          </View>
        </View>
      </View>

      {/* Project Creation Inline Box - Appears directly below service boxes */}
      {showProjectCreationModal && (
        <View style={styles.inlineFormContainer}>
          <View style={styles.inlineFormHeader}>
            <Text style={styles.inlineFormTitle}>New {selectedServiceType} Project</Text>
            <View style={styles.stepIndicator}>
              <View style={[styles.stepDot, currentStep >= 1 && styles.stepDotActive]} />
              <View style={[styles.stepLine, currentStep >= 2 && styles.stepLineActive]} />
              <View style={[styles.stepDot, currentStep >= 2 && styles.stepDotActive]} />
            </View>
            <Text style={styles.stepText}>Step {currentStep} of 2</Text>
          </View>

          <View style={styles.inlineFormContent}>
            {currentStep === 1 ? (
              <View style={styles.stepContent}>
                <SectionHeader
                  title="Project Details"
                  subtitle="Tell us about your project"
                />
                
                <Text style={styles.label}>Project Name *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. E-commerce Platform"
                  placeholderTextColor="#CCCCCC"
                  value={projectName}
                  onChangeText={setProjectName}
                />

                <Text style={styles.label}>Project Description *</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Describe your project in detail..."
                  placeholderTextColor="#CCCCCC"
                  value={projectDescription}
                  onChangeText={setProjectDescription}
                  multiline
                  numberOfLines={4}
                />

                <Text style={styles.label}>Project Goals</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="What do you want to achieve with this project?"
                  placeholderTextColor="#CCCCCC"
                  value={projectGoals}
                  onChangeText={setProjectGoals}
                  multiline
                  numberOfLines={3}
                />

                <Text style={styles.label}>Budget Range</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. $5,000 - $10,000"
                  placeholderTextColor="#CCCCCC"
                  value={budgetRange}
                  onChangeText={setBudgetRange}
                />

                <Text style={styles.label}>Preferred Timeline</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 4-6 weeks"
                  placeholderTextColor="#CCCCCC"
                  value={timeline}
                  onChangeText={setTimeline}
                />

                <View style={styles.buttonRow}>
                  <TouchableOpacity
                    style={styles.secondaryButtonNoFlex}
                    onPress={handleCloseProjectCreation}
                  >
                    <Text style={styles.secondaryButtonLabel}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryButton, styles.primaryButtonInRow, (!projectName.trim() || !projectDescription.trim()) && styles.buttonDisabled]}
                    onPress={handleProjectFormNext}
                    disabled={!projectName.trim() || !projectDescription.trim()}
                  >
                    <Text style={[styles.primaryButtonLabel, { transform: [{ translateY: 0.19 }] }]}>Next →</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.stepContent}>
                <SectionHeader
                  title="Contact Information"
                  subtitle="How can we reach you?"
                />
                
                <Text style={styles.label}>Full Name *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Your full name"
                  placeholderTextColor="#CCCCCC"
                  value={contactName}
                  onChangeText={setContactName}
                />

                <Text style={styles.label}>Email Address *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="your@email.com"
                  placeholderTextColor="#CCCCCC"
                  value={contactEmail}
                  onChangeText={setContactEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                <Text style={styles.label}>Phone Number</Text>
                <TextInput
                  style={styles.input}
                  placeholder="+1 (555) 123-4567"
                  placeholderTextColor="#CCCCCC"
                  value={contactPhone}
                  onChangeText={setContactPhone}
                  keyboardType="phone-pad"
                />

                <Text style={styles.label}>Company / Organization</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Your company name"
                  placeholderTextColor="#CCCCCC"
                  value={company}
                  onChangeText={setCompany}
                />

                <Text style={styles.label}>Additional Notes</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Any additional information you'd like to share..."
                  placeholderTextColor="#CCCCCC"
                  value={additionalNotes}
                  onChangeText={setAdditionalNotes}
                  multiline
                  numberOfLines={4}
                />

                <View style={styles.buttonRow}>
                  <TouchableOpacity
                    style={styles.secondaryButtonNoFlex}
                    onPress={handleCloseProjectCreation}
                  >
                    <Text style={styles.secondaryButtonLabel}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryButton, styles.primaryButtonInRow, (isSubmitting || !contactName.trim() || !contactEmail.trim()) && styles.buttonDisabled]}
                    onPress={handleProjectFormSubmit}
                    disabled={isSubmitting || !contactName.trim() || !contactEmail.trim()}
                  >
                    <Text style={[styles.primaryButtonLabel, { transform: [{ translateY: 0.985 }] }]}>
                      {isSubmitting ? "Submitting..." : "Submit"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      )}

      <View style={styles.projectList}>
        {allProjects.map((project) => {
          if (__DEV__ && allProjects.indexOf(project) === 0) {
            console.log('[ProjectsScreen] iOS - Rendering project list:', { 
              allProjectsCount: allProjects.length, 
              projectIds: allProjects.map(p => p.id),
              selectedProjectId: selectedProjectId,
              selectedProjectExists: !!selectedProject
            });
          }
          return (
          <TouchableOpacity
            key={project.id}
            style={[
              styles.projectItem,
              selectedProjectId === project.id && styles.projectItemActive
            ]}
            onPress={() => setSelectedProjectId(project.id)}
          >
                  <View style={[
                    styles.projectStatus,
                    (project.progress >= 100 || project.status === "Completed") && styles.projectStatusDone,
                    project.status === "Declined" && styles.projectStatusDeclined,
                    project.status === "Pending" && styles.projectStatusPending,
                    project.status === "In Progress" && styles.projectStatusInProgress
                  ]}>
                    <Text style={[
                      styles.projectStatusLabel,
                      (project.progress >= 100 || project.status === "Completed") && styles.projectStatusDoneLabel,
                      project.status === "Declined" && styles.projectStatusDeclinedLabel,
                      project.status === "Pending" && styles.projectStatusPendingLabel,
                      project.status === "In Progress" && styles.projectStatusInProgressLabel
                    ]}>
                      {(project.progress >= 100 || project.status === "Completed") ? "Completed" : project.status === "In Progress" ? "In Progress" : project.status}
                    </Text>
                  </View>
            <View style={styles.projectInfo}>
              <Text style={styles.projectName}>{project.name}</Text>
              <Text style={styles.projectMeta}>
                {project.status === "Pending" ? "Pending review" : project.status === "Declined" ? "Request declined" : project.status === "In Progress" ? `Due ${new Date(project.dueDate).toLocaleDateString()}` : `Due ${new Date(project.dueDate).toLocaleDateString()}`} • {project.progress >= 100 ? "Done" : project.status === "Pending" || project.status === "Declined" ? "" : `${project.progress}% complete`}
              </Text>
            </View>
          </TouchableOpacity>
          );
        })}
      </View>

      {selectedProject ? (
        <View style={styles.projectDetail}>
          <SectionHeader
            title={selectedProject.name}
            subtitle="Deep dive into project health"
          />

          <View style={styles.tabRow}>
            {(["overview", "tickets", "files", "invoices"] as const).map((tab) => (
              <TouchableOpacity
                key={`${tab}-${activeTab === tab ? 'active' : 'inactive'}`}
                style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
                onPress={() => {
                  setActiveTab(tab);
                  // Force Android to recalculate shadows immediately
                  if (Platform.OS === "android") {
                    requestAnimationFrame(() => {
                      // Trigger layout recalculation
                    });
                  }
                }}
              >
                <Text
                  style={[styles.tabLabel, activeTab === tab && styles.tabLabelActive]}
                >
                  {tab === "overview"
                    ? "Status"
                    : tab === "tickets"
                    ? "Tickets"
                    : tab === "files"
                    ? "Files"
                    : "Invoices"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {activeTab === "overview" ? (
            <View style={styles.overviewCard}>
              <Text style={styles.overviewDescription}>{selectedProject.description}</Text>
              {selectedProject.status !== "Declined" && selectedProject.status !== "Pending" ? (
                <>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        selectedProject.progress >= 100 && styles.progressFillDone,
                        { width: `${Math.min(selectedProject.progress, 100)}%` }
                      ]}
                    />
                  </View>
                  <Text style={styles.overviewMeta}>
                    Progress: {selectedProject.progress >= 100 ? "Done" : `${selectedProject.progress}%`} • Due {new Date(selectedProject.dueDate).toLocaleDateString()}
                  </Text>
                </>
              ) : selectedProject.status === "Pending" ? (
                <View style={styles.statusMessageCard}>
                  <Text style={styles.statusMessageText}>
                    ⏳ Your project request is pending review. Our team will contact you ASAP to discuss further details and confirm your project.
                  </Text>
                </View>
              ) : (
                <View style={[styles.statusMessageCard, styles.statusMessageDeclined]}>
                  <Text style={[styles.statusMessageText, styles.statusMessageDeclinedText]}>
                    {selectedProject.description}
                  </Text>
                </View>
              )}
            </View>
          ) : null}

          {activeTab === "tickets" ? (
            <View style={styles.sectionCard}>
              <SectionHeader title="Project Tickets" subtitle="View tickets or submit a new one" />
              
              <TouchableOpacity
                style={[
                  styles.newTicketButton,
                  showNewTicketForm && styles.cancelButton
                ]}
                onPress={() => {
                  setShowNewTicketForm(!showNewTicketForm);
                }}
              >
                <Text style={styles.newTicketButtonLabel}>
                  {showNewTicketForm ? "Cancel" : "+ New Ticket"}
                </Text>
              </TouchableOpacity>

              {showNewTicketForm ? (
                <View style={styles.newTicketForm}>
                  <Text style={styles.label}>Subject</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Brief description of your issue"
                    placeholderTextColor={colors.textSecondary}
                    value={newTicketSubject}
                    onChangeText={setNewTicketSubject}
                  />
                  <Text style={styles.label}>Message</Text>
                  <TextInput
                    style={styles.textArea}
                    placeholder="Describe your issue or question in detail..."
                    placeholderTextColor={colors.textSecondary}
                    value={newTicketMessage}
                    onChangeText={setNewTicketMessage}
                    multiline
                    numberOfLines={4}
                  />
                  <TouchableOpacity
                    style={[styles.primaryButton, (!newTicketSubject.trim() || !newTicketMessage.trim()) && styles.buttonDisabled]}
                    onPress={handleSubmitTicket}
                    disabled={!newTicketSubject.trim() || !newTicketMessage.trim()}
                  >
                    <Text style={styles.primaryButtonLabel}>Submit Ticket</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {selectedTicket ? (
                <View style={styles.ticketDetailCard}>
                  <View style={styles.ticketDetailHeader}>
                    <Text style={styles.ticketDetailTitle}>{selectedTicket.subject}</Text>
                    <TouchableOpacity onPress={() => setSelectedTicket(null)}>
                      <Text style={styles.closeButton}>✕</Text>
                    </TouchableOpacity>
                  </View>
                  
                  <View style={styles.ticketDetailBadge}>
                    <Text style={styles.ticketDetailBadgeLabel}>{formatTicketStatus(selectedTicket.status)}</Text>
                  </View>
                  
                  <View style={styles.ticketDetailSection}>
                    <Text style={styles.ticketDetailLabel}>Your Message:</Text>
                    <Text style={styles.ticketDetailText}>{selectedTicket.message}</Text>
                    <Text style={styles.ticketDetailMeta}>
                      Created: {new Date(selectedTicket.updatedAt).toLocaleString()}
                    </Text>
                  </View>

                  {selectedTicket.replies && selectedTicket.replies.length > 0 ? (
                    <View style={styles.ticketDetailSection}>
                      <Text style={styles.ticketDetailLabel}>Conversation ({selectedTicket.replies.length} replies):</Text>
                      {selectedTicket.replies
                        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
                        .map((reply) => (
                          <View key={reply.id} style={styles.replyCard}>
                            <Text style={styles.replyHeader}>
                              {reply.senderRole === "admin" ? "Admin" : reply.senderName || "You"} • {new Date(reply.timestamp).toLocaleString()}
                            </Text>
                            <Text style={styles.replyMessage}>{reply.message}</Text>
                          </View>
                        ))}
                    </View>
                  ) : null}

                  {selectedTicket.status !== "Resolved" && (
                    <View style={styles.ticketDetailSection}>
                      <Text style={styles.ticketDetailLabel}>Reply to Admin:</Text>
                      <TextInput
                        style={styles.textArea}
                        placeholder="Type your reply..."
                        placeholderTextColor={colors.textSecondary}
                        value={ticketReplyMessage}
                        onChangeText={setTicketReplyMessage}
                        multiline
                        numberOfLines={4}
                      />
                      <View style={styles.ticketActionRow}>
                        <TouchableOpacity
                          style={[
                            styles.replyButton,
                            !ticketReplyMessage.trim() && styles.buttonDisabled
                          ]}
                          onPress={handleReplyToTicket}
                          disabled={!ticketReplyMessage.trim()}
                        >
                          <Text style={styles.replyButtonLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Send Reply</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.closeTicketButton}
                          onPress={() => handleCloseTicket(selectedTicket)}
                        >
                          <Text style={styles.closeTicketButtonLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Close Ticket</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  {selectedTicket.status === "Resolved" && (
                    <View style={styles.ticketDetailSection}>
                      <Text style={styles.resolvedText}>✓ This ticket has been resolved</Text>
                    </View>
                  )}
                </View>
              ) : (
                <>
                  {projectTickets.map((ticket) => (
                    <View key={ticket.id} style={styles.ticketRow}>
                      <View style={styles.ticketContent}>
                        <View style={styles.ticketBadge}>
                          <Text style={styles.ticketBadgeLabel}>{formatTicketStatus(ticket.status)}</Text>
                        </View>
                        <View style={styles.ticketBody}>
                          <Text style={styles.ticketTitle}>{ticket.subject}</Text>
                          {ticket.message ? (
                            <Text style={styles.ticketMessage}>{ticket.message}</Text>
                          ) : null}
                          {ticket.replies && ticket.replies.length > 0 ? (
                            <Text style={styles.replyIndicator}>
                              {ticket.replies.length} admin reply(ies)
                            </Text>
                          ) : null}
                          <Text style={styles.ticketMeta}>
                            Updated {new Date(ticket.updatedAt).toLocaleString()}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={styles.viewButton}
                        onPress={() => handleViewTicket(ticket)}
                      >
                        <Text style={styles.viewButtonText}>View</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  {projectTickets.length === 0 && !showNewTicketForm ? (
                    <Text style={styles.emptyText}>No tickets yet. Submit one above or automations keep things smooth!</Text>
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          {activeTab === "files" ? (
            <View style={styles.sectionCard}>
              <SectionHeader title="Project Files" subtitle="View files or upload new ones for admin" />
              
              <TouchableOpacity
                style={[
                  styles.newTicketButton,
                  showFileUploadForm && styles.cancelButton
                ]}
                onPress={() => {
                  setShowFileUploadForm(!showFileUploadForm);
                }}
              >
                <Text style={styles.newTicketButtonLabel}>
                  {showFileUploadForm ? "Cancel" : "+ Upload File"}
                </Text>
              </TouchableOpacity>

              {showFileUploadForm ? (
                <View style={styles.newTicketForm}>
                  <Text style={styles.label}>File Name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Design.pdf"
                    placeholderTextColor={colors.textSecondary}
                    value={fileUploadName}
                    onChangeText={setFileUploadName}
                  />
                  <Text style={styles.label}>Select File</Text>
                  <TouchableOpacity
                    style={styles.filePickButton}
                    onPress={handleSelectFile}
                  >
                    <Text style={styles.filePickButtonLabel}>
                      {fileUploadUri ? `Selected: ${fileUploadName}` : "Select File"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryButton, (!fileUploadName.trim() || !fileUploadUri) && styles.buttonDisabled]}
                    onPress={handleUploadFile}
                    disabled={!fileUploadName.trim() || !fileUploadUri}
                  >
                    <Text style={styles.primaryButtonLabel}>Upload File</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {projectFiles.map((file) => {
                // Determine if file is from admin or user using history entry
                const historyEntry = (file as any).historyEntry;
                const isFromAdmin = historyEntry?.action === "File Uploaded by Admin";
                const isFromUser = historyEntry?.action === "File Uploaded";
                // Badge text: "Received" if from admin, "Sent" if from user
                const badgeText = isFromAdmin ? "Received" : (isFromUser ? "Sent" : "");
                return (
                  <View key={file.id} style={styles.fileRow}>
                    <View style={styles.fileContent}>
                      <View style={styles.fileInfo}>
                        <Text style={styles.fileName}>{file.name}</Text>
                        <Text style={styles.fileMeta}>
                          Uploaded {new Date(file.uploadedAt).toLocaleDateString()}
                        </Text>
                      </View>
                      {badgeText ? (
                        <View style={[
                          styles.fileBadge,
                          badgeText === "Sent" && { backgroundColor: `${colors.electricBlue}30` }
                        ]}>
                          <Text style={styles.fileBadgeLabel}>{badgeText}</Text>
                        </View>
                      ) : null}
                    </View>
                    {file.url && badgeText !== "Sent" ? (
                      <TouchableOpacity
                        style={[styles.viewButton, { backgroundColor: colors.electricGreen }]}
                        onPress={() => handleDownloadFile(file.url, file.name)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.viewButtonText}>Download</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })}
              {projectFiles.length === 0 && !showFileUploadForm ? (
                <Text style={styles.emptyText}>Upload assets to keep collaborators aligned.</Text>
              ) : null}
            </View>
          ) : null}

          {activeTab === "invoices" ? (
            <View style={styles.sectionCard}>
              <SectionHeader title="Project Invoices" subtitle="View invoices or upload payment receipts" />
              
              <TouchableOpacity
                style={[
                  styles.newTicketButton,
                  showInvoiceUploadForm && styles.cancelButton
                ]}
                onPress={() => {
                  setShowInvoiceUploadForm(!showInvoiceUploadForm);
                }}
              >
                <Text style={styles.newTicketButtonLabel}>
                  {showInvoiceUploadForm ? "Cancel" : "+ Upload Invoice/Receipt"}
                </Text>
              </TouchableOpacity>

              {showInvoiceUploadForm ? (
                <View style={styles.newTicketForm}>
                  <Text style={styles.label}>Invoice/Receipt Title</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Receipt - Sprint 4"
                    placeholderTextColor={colors.textSecondary}
                    value={invoiceUploadTitle}
                    onChangeText={setInvoiceUploadTitle}
                  />
                  <Text style={styles.label}>Amount</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. 1200"
                    placeholderTextColor={colors.textSecondary}
                    value={invoiceUploadAmount}
                    onChangeText={setInvoiceUploadAmount}
                    keyboardType="numeric"
                  />
                  <Text style={styles.label}>Select Invoice/Receipt</Text>
                  <TouchableOpacity
                    style={styles.filePickButton}
                    onPress={handleSelectInvoice}
                  >
                    <Text style={styles.filePickButtonLabel}>
                      {invoiceUploadUri ? "Invoice/Receipt Selected" : "Select Invoice/Receipt"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryButton, (!invoiceUploadTitle.trim() || !invoiceUploadAmount.trim() || !invoiceUploadUri) && styles.buttonDisabled]}
                    onPress={handleUploadInvoice}
                    disabled={!invoiceUploadTitle.trim() || !invoiceUploadAmount.trim() || !invoiceUploadUri}
                  >
                    <Text style={styles.primaryButtonLabel}>Upload Invoice</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {projectInvoices.map((invoice) => {
                // Use fullProjectHistory to include data entries (tickets, files, invoices)
                const historyEntry = fullProjectHistory.find((entry) => entry.id === invoice.id);
                const hasFile = !!historyEntry?.input.uri;
                // Determine if invoice is from admin or user
                const isFromAdmin = historyEntry?.action === "Invoice Uploaded by Admin";
                const isFromUser = historyEntry?.action === "Invoice/Receipt Uploaded";
                // Badge text: "Received" if from admin, "Sent" if from user, otherwise use invoice status
                const badgeText = isFromAdmin ? "Received" : (isFromUser ? "Sent" : (invoice.status || "Sent"));
                // Only show download for received invoices (from admin), not sent invoices (from user)
                const showDownload = hasFile && badgeText !== "Sent";
                return (
                  <View
                    key={invoice.id}
                    style={[
                      styles.invoiceRow,
                      selectedInvoice?.id === invoice.id && styles.invoiceRowActive,
                      styles.invoiceRowContainer
                    ]}
                  >
                    <TouchableOpacity
                      style={styles.invoiceContent}
                      onPress={() => setSelectedInvoice(invoice)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.invoiceInfo}>
                        <Text style={styles.invoiceTitle} numberOfLines={1} ellipsizeMode="tail">
                          {invoice.title}
                        </Text>
                        <Text style={styles.invoiceMeta}>
                          ${invoice.amount} • Due {new Date(invoice.dueOn).toLocaleDateString()}
                        </Text>
                      </View>
                      <View style={[
                        styles.invoiceBadge,
                        badgeText === "Sent" && { backgroundColor: `${colors.electricBlue}30` }
                      ]}>
                        <Text style={styles.invoiceBadgeLabel}>{badgeText}</Text>
                      </View>
                    </TouchableOpacity>
                    {showDownload ? (
                      <TouchableOpacity
                        style={[styles.viewButton, { backgroundColor: colors.electricGreen }]}
                        onPress={() => handleDownloadInvoice(invoice)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.viewButtonText}>Download</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })}
              {projectInvoices.length === 0 && !showInvoiceUploadForm ? (
                <Text style={styles.emptyText}>
                  No invoices yet. Upload one above or generate one from the Tools tab.
                </Text>
              ) : null}

              {selectedInvoice ? (
                <View style={styles.paymentCard}>
                  <Text style={styles.paymentTitle}>Manual Whish Money payment</Text>
                  <Text style={styles.paymentDescription}>
                    Upload or paste your receipt confirmation to mark this invoice as paid.
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Receipt URL or notes"
                    placeholderTextColor={colors.textSecondary}
                    value={receiptUrl}
                    onChangeText={setReceiptUrl}
                  />
                  <TouchableOpacity style={styles.primaryButton} onPress={handleMarkPaid}>
                    <Text style={styles.primaryButtonLabel}>Mark as paid</Text>
                  </TouchableOpacity>
                  {selectedInvoice.receiptUrl ? (
                    <Text style={styles.paymentReceipt}>
                      Receipt stored at {selectedInvoice.receiptUrl}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={styles.emptyText}>Select a project to explore details.</Text>
      )}
    </ScrollView>
  );
};


const formatTicketStatus = (status: string) => {
  if (status.trim().toLowerCase() === "in progress") {
    return "Ongoing";
  }
  return status;
};

const createStyles = (colors: ReturnType<typeof getColors>, isDark: boolean) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.lg + 100
  },
  pageHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm
  },
  headerLeft: {
    flex: 1
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  badge: {
    backgroundColor: "#FF3B30",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center"
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700"
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: colors.textPrimary
  },
  pageSubtitle: {
    color: colors.textSecondary,
    marginTop: 4
  },
  refreshButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.electricBlue,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  refreshLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 20,
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {}) // Lift text 0.25mm up on iOS only
  },
  serviceBoxesContainer: {
    marginBottom: spacing.xl
  },
  centeredSectionHeader: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm
  },
  centeredSectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.textPrimary,
    textAlign: "center",
    paddingTop: spacing.md
  },
  centeredSectionSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    textAlign: "center"
  },
  serviceBoxesRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.xs,
    width: "100%",
    alignItems: "stretch"
  },
  serviceBox: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 0,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 80,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
    overflow: "visible"
  },
  serviceBoxInner: {
    width: "100%",
    padding: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 80
  },
  serviceBoxIcon: {
    marginBottom: spacing.xs
  },
  serviceBoxTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textPrimary,
    textAlign: "center"
  },
  serviceBoxSelected: {
    backgroundColor: isDark ? `${colors.electricBlue}10` : colors.surface,
    borderColor: colors.electricBlue,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 0,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 80,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.6,
    shadowRadius: 15,
    elevation: 10,
    overflow: "visible"
  },
  serviceBoxTitleSelected: {
    color: colors.textPrimary
  },
  projectList: {
    flexDirection: "column",
    gap: spacing.sm,
    marginBottom: spacing.lg
  },
  projectItem: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border
  },
  projectItemActive: {
    borderColor: colors.electricBlue,
    shadowColor: colors.cardShadow,
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4
  },
  projectStatus: {
    backgroundColor: `${colors.electricBlue}20`,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    marginRight: spacing.md
  },
  projectStatusLabel: {
    fontSize: 12,
    color: colors.textPrimary,
    fontWeight: "700"
  },
  projectInfo: {
    flex: 1
  },
  projectName: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary
  },
  projectMeta: {
    color: colors.textSecondary,
    fontSize: 12
  },
  projectDetail: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border
  },
  tabRow: {
    flexDirection: "row",
    marginVertical: spacing.md,
    backgroundColor: isDark ? colors.surface : "#E7F8FF",
    borderRadius: radius.md,
    padding: spacing.xs,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.electricBlue,
    overflow: "visible"
  },
  tabButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "transparent",
    overflow: "hidden"
  },
  tabButtonActive: {
    backgroundColor: colors.electricGreen,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4,
    overflow: "visible"
  },
  tabLabel: {
    color: isDark ? "#FFFFFF" : colors.textSecondary,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 20,
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {}) // Lift text 0.25mm up on iOS only
  },
  tabLabelActive: {
    color: isDark ? "#000000" : colors.textPrimary,
    textAlign: "center",
    lineHeight: 20,
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {}) // Lift text 0.25mm up on iOS only
  },
  overviewCard: {
    backgroundColor: isDark ? colors.surface : "#F1FBFF",
    borderRadius: radius.md,
    padding: spacing.lg
  },
  overviewDescription: {
    color: colors.textPrimary,
    marginBottom: spacing.md
  },
  progressTrack: {
    backgroundColor: "#D6ECFF",
    borderRadius: radius.md,
    height: 10,
    overflow: "hidden"
  },
  progressFill: {
    height: 10,
    backgroundColor: colors.electricGreen
  },
  progressFillDone: {
    backgroundColor: colors.electricGreen
  },
  projectStatusDone: {
    backgroundColor: `${colors.electricGreen}30`
  },
  projectStatusDoneLabel: {
    color: colors.textPrimary
  },
  projectStatusDeclined: {
    backgroundColor: "#FF3B3020"
  },
  projectStatusDeclinedLabel: {
    color: "#FF3B30"
  },
  projectStatusPending: {
    backgroundColor: `${colors.electricBlue}20`
  },
  projectStatusPendingLabel: {
    color: colors.textPrimary
  },
  projectStatusInProgress: {
    backgroundColor: `${colors.electricGreen}30`
  },
  projectStatusInProgressLabel: {
    color: colors.textPrimary
  },
  overviewMeta: {
    marginTop: spacing.md,
    color: colors.textSecondary
  },
  statusMessageCard: {
    backgroundColor: `${colors.electricBlue}10`,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    borderLeftWidth: 4,
    borderLeftColor: colors.electricBlue
  },
  statusMessageDeclined: {
    backgroundColor: "#FF3B3010",
    borderLeftColor: "#FF3B30"
  },
  statusMessageText: {
    fontSize: 14,
    color: colors.textPrimary,
    lineHeight: 20
  },
  statusMessageDeclinedText: {
    color: "#FF3B30"
  },
  sectionCard: {
    backgroundColor: isDark ? colors.surface : "#F9FCFF",
    borderRadius: radius.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border
  },
  ticketRow: {
    flexDirection: "row",
    marginBottom: spacing.md,
    alignItems: "center",
    justifyContent: "space-between"
  },
  ticketContent: {
    flexDirection: "row",
    flex: 1
  },
  ticketBadge: {
    backgroundColor: `${colors.electricBlue}20`,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs * 0.3,
    borderRadius: radius.md,
    marginRight: spacing.md,
    alignItems: "center",
    justifyContent: "center"
  },
  ticketBadgeLabel: {
    color: colors.textPrimary,
    fontWeight: "700",
    fontSize: 12,
    textAlign: "center"
  },
  ticketBody: {
    flex: 1
  },
  ticketTitle: {
    color: colors.textPrimary,
    fontWeight: "600"
  },
  ticketMeta: {
    color: colors.textSecondary,
    fontSize: 12
  },
  fileRow: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md
  },
  fileContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm
  },
  fileInfo: {
    flex: 1,
    marginRight: spacing.sm
  },
  fileBadge: {
    backgroundColor: `${colors.electricGreen}30`,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    marginTop: spacing.xs
  },
  fileBadgeLabel: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "700"
  },
  fileName: {
    color: colors.textPrimary,
    fontWeight: "600"
  },
  fileMeta: {
    color: colors.textSecondary,
    fontSize: 12
  },
  invoiceRowContainer: {
    marginBottom: spacing.sm
  },
  invoiceRow: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    marginBottom: spacing.sm
  },
  invoiceContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: spacing.sm
  },
  invoiceInfo: {
    flex: 1,
    marginRight: spacing.sm
  },
  invoiceRowActive: {
    borderColor: colors.electricBlue,
    backgroundColor: colors.surface
  },
  invoiceTitle: {
    color: colors.textPrimary,
    fontWeight: "600"
  },
  invoiceMeta: {
    color: colors.textSecondary,
    fontSize: 12
  },
  invoiceBadge: {
    backgroundColor: `${colors.electricGreen}30`,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    marginTop: spacing.xs
  },
  invoiceBadgeLabel: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "700"
  },
  viewButton: {
    backgroundColor: colors.electricGreen,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    alignSelf: "flex-start",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  viewButtonText: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "600",
    fontSize: 12
  },
  paymentCard: {
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    backgroundColor: colors.surface
  },
  paymentTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary
  },
  paymentDescription: {
    color: colors.textSecondary,
    marginVertical: spacing.sm
  },
  primaryButton: {
    backgroundColor: colors.electricBlue,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    marginTop: spacing.sm,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  primaryButtonLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20,
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {}) // Lift text 0.25mm up on iOS only
  },
  buttonDisabled: {
    opacity: 0.5
  },
  filePickButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4
  },
  filePickButtonLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
    textAlign: "center",
    lineHeight: 18
  },
  paymentReceipt: {
    marginTop: spacing.sm,
    color: colors.textSecondary
  },
  emptyText: {
    textAlign: "center",
    color: colors.textSecondary
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
    textAlign: "left",
    writingDirection: "ltr"
  },
  newTicketButton: {
    backgroundColor: colors.electricBlue,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    marginBottom: spacing.md,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  newTicketButtonLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700"
  },
  cancelButton: {
    backgroundColor: colors.electricGreen
  },
  newTicketForm: {
    borderWidth: 1,
    borderColor: colors.electricBlue,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    backgroundColor: isDark ? colors.surface : "#F1FBFF"
  },
  textArea: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    minHeight: 100,
    textAlignVertical: "top",
    marginBottom: spacing.sm
  },
  ticketMessage: {
    color: colors.textPrimary,
    marginTop: spacing.xs,
    marginBottom: spacing.xs
  },
  replyIndicator: {
    color: "#FF3B30",
    fontSize: 12,
    fontWeight: "600",
    marginTop: spacing.xs
  },
  label: {
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: "600"
  },
  ticketDetailCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.md
  },
  ticketDetailHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md
  },
  ticketDetailTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1
  },
  closeButton: {
    fontSize: 24,
    color: colors.textSecondary,
    padding: spacing.xs,
    lineHeight: 24
  },
  ticketDetailBadge: {
    backgroundColor: `${colors.electricBlue}20`,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs * 0.3,
    borderRadius: radius.md,
    alignSelf: "flex-start",
    marginBottom: spacing.md
  },
  ticketDetailBadgeLabel: {
    color: colors.textPrimary,
    fontWeight: "700",
    fontSize: 12
  },
  ticketDetailSection: {
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.electricBlue,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: isDark ? colors.surface : colors.surface
  },
  ticketDetailLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
    marginBottom: spacing.sm
  },
  ticketDetailText: {
    color: colors.textPrimary,
    marginBottom: spacing.xs,
    lineHeight: 20
  },
  ticketDetailMeta: {
    color: colors.textSecondary,
    fontSize: 12
  },
  replyCard: {
    backgroundColor: "#F1FBFF",
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderLeftWidth: 3,
    borderLeftColor: colors.electricBlue
  },
  replyHeader: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textSecondary,
    marginBottom: spacing.xs
  },
  replyMessage: {
    color: colors.textPrimary,
    lineHeight: 20
  },
  ticketActionRow: {
    flexDirection: "row",
    gap: spacing.xs,
    marginTop: spacing.md
  },
  replyButton: {
    flex: 1,
    backgroundColor: colors.electricBlue,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  replyButtonLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700",
    fontSize: 12,
    textAlign: "center"
  },
  closeTicketButton: {
    flex: 1,
    backgroundColor: colors.surface,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4
  },
  closeTicketButtonLabel: {
    color: colors.textPrimary,
    fontWeight: "600",
    fontSize: 12,
    textAlign: "center"
  },
  resolvedText: {
    color: colors.textPrimary,
    fontWeight: "600",
    fontSize: 14,
    textAlign: "center",
    padding: spacing.md,
    backgroundColor: `${colors.electricGreen}30`,
    borderRadius: radius.md
  },
  // Inline form styles
  inlineFormContainer: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.electricBlue,
    borderRadius: radius.md,
    marginTop: spacing.md,
    marginBottom: spacing.lg
  },
  inlineFormHeader: {
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    alignItems: "center",
    justifyContent: "center"
  },
  inlineFormTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: spacing.sm,
    textAlign: "center"
  },
  inlineFormContent: {
    padding: spacing.lg
  },
  stepIndicator: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm
  },
  stepDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.border
  },
  stepDotActive: {
    backgroundColor: colors.electricBlue
  },
  stepLine: {
    width: 60,
    height: 2,
    backgroundColor: colors.border,
    marginHorizontal: spacing.xs
  },
  stepLineActive: {
    backgroundColor: colors.electricBlue
  },
  stepText: {
    textAlign: "center",
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: spacing.xs
  },
  stepContent: {
    marginTop: spacing.lg
  },
  primaryButtonInRow: {
    flex: 1,
    marginTop: 0
  },
  secondaryButton: {
    backgroundColor: colors.electricGreen,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.electricGreen,
    flex: 1,
    marginRight: spacing.sm
  },
  secondaryButtonNoFlex: {
    backgroundColor: colors.electricGreen,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  secondaryButtonLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 22,
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.945 }] } : {}) // Lift text 0.25mm up on iOS only
  },
  buttonRow: {
    flexDirection: "row",
    marginTop: spacing.xl
  }
});

export default ProjectsScreen;

