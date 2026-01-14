import React, { useState, useMemo, useEffect, useRef } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
  Linking,
  PanResponder,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
  Keyboard
} from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as MediaLibrary from "expo-media-library";
import * as DocumentPicker from "expo-document-picker";
import { SectionHeader } from "@components/SectionHeader";
import { useAuth } from "@contexts/AuthContext";
import { useAppData } from "@contexts/AppDataContext";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";
import { saveItem, getItem, StorageKeys } from "@store/storage";
import type { ClientTicket, Project, Invoice, ProjectFile, ProjectHistoryItem, ServiceType, UserServiceAssignment, User, ProjectRequest, AgentRequest } from "@types";
import { api } from "@services/api";
import { MAIN_BACKEND_URL } from "../config/api";

type AdminTab = "tickets" | "projects" | "requests" | "invoices" | "files" | "users";

// Helper function for user-specific Admin UI state key
const getUserAdminUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.ADMIN_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.ADMIN_UI_STATE}:${sanitizedEmail}`;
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

// Type for Admin UI state
type AdminUIState = {
  activeTab: AdminTab;
  selectedUserId: string | null;
  selectedTicketId: string | null;
  replyMessage: string;
  selectedProjectId: string;
  progressUpdate: string;
  newProgress: string;
  invoiceTitle: string;
  invoiceAmount: string;
  invoiceProjectId: string;
  invoiceDueDate: string;
  invoiceFileUri: string | null;
  invoiceFileName: string;
  invoiceUserId: string;
  fileName: string;
  fileUri: string | null;
  fileProjectId: string;
  fileUserId: string;
  showEmailInput: boolean;
  emailInput: string;
  pendingServiceType: ServiceType | null;
  serviceDueDate: string;
  selectedAssignmentId: string | null;
  progressValue: number;
  selectedRequestId: string | null;
  requestDueDate: string;
  selectedAgentRequestId: string | null;
  showAgentRequests: boolean;
};

const AdminScreen = () => {
  const { user, token } = useAuth();
  const { projects, invoices, pushNotification, adminProjectHistory, loadAdminProjectHistory, adminNotifications, appendProjectHistory, markNotificationAsRead } = useAppData();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const [activeTab, setActiveTab] = useState<AdminTab>("tickets");
  
  // Users state
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  
  // Tickets state
  const [clientTickets, setClientTickets] = useState<ClientTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<ClientTicket | null>(null);
  const [replyMessage, setReplyMessage] = useState("");
  
  // Projects state
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [progressUpdate, setProgressUpdate] = useState("");
  const [newProgress, setNewProgress] = useState("");
  
  // Invoices state
  const [invoiceTitle, setInvoiceTitle] = useState("");
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [invoiceProjectId, setInvoiceProjectId] = useState("");
  const [invoiceDueDate, setInvoiceDueDate] = useState("");
  const [invoiceFileUri, setInvoiceFileUri] = useState<string | null>(null);
  const [invoiceFileName, setInvoiceFileName] = useState("");
  const [invoiceUserId, setInvoiceUserId] = useState("");
  
  // Files state
  const [fileName, setFileName] = useState("");
  const [fileUri, setFileUri] = useState<string | null>(null);
  const [fileProjectId, setFileProjectId] = useState("");
  const [fileUserId, setFileUserId] = useState("");
  
  // Service assignments state
  const [serviceAssignments, setServiceAssignments] = useState<UserServiceAssignment[]>([]);
  const [showEmailInput, setShowEmailInput] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [pendingServiceType, setPendingServiceType] = useState<ServiceType | null>(null);
  const [serviceDueDate, setServiceDueDate] = useState("");
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [progressValue, setProgressValue] = useState(0);
  const sliderTrackRef = useRef<View>(null);
  const [sliderWidth, setSliderWidth] = useState(0);
  const [isAssigning, setIsAssigning] = useState(false);
  
  // Project requests state
  const [projectRequests, setProjectRequests] = useState<ProjectRequest[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<ProjectRequest | null>(null);
  const [requestDueDate, setRequestDueDate] = useState("");
  
  // Agent requests state
  const [agentRequests, setAgentRequests] = useState<AgentRequest[]>([]);
  const [selectedAgentRequest, setSelectedAgentRequest] = useState<AgentRequest | null>(null);
  const [showAgentRequests, setShowAgentRequests] = useState(false);
  
  // Load Admin UI state from storage
  useEffect(() => {
    const loadAdminUIState = async () => {
      try {
        const key = getUserAdminUIStateKey(user?.email);
        const stored = await getItem<AdminUIState>(key);
        if (stored) {
          setActiveTab(stored.activeTab ?? "tickets");
          setSelectedUserId(stored.selectedUserId);
          setReplyMessage(stored.replyMessage ?? "");
          setSelectedProjectId(stored.selectedProjectId ?? "");
          setProgressUpdate(stored.progressUpdate ?? "");
          setNewProgress(stored.newProgress ?? "");
          setInvoiceTitle(stored.invoiceTitle ?? "");
          setInvoiceAmount(stored.invoiceAmount ?? "");
          setInvoiceProjectId(stored.invoiceProjectId ?? "");
          setInvoiceDueDate(stored.invoiceDueDate ?? "");
          setInvoiceFileUri(stored.invoiceFileUri);
          setInvoiceFileName(stored.invoiceFileName ?? "");
          setInvoiceUserId(stored.invoiceUserId ?? "");
          setFileName(stored.fileName ?? "");
          setFileUri(stored.fileUri);
          setFileProjectId(stored.fileProjectId ?? "");
          setFileUserId(stored.fileUserId ?? "");
          setShowEmailInput(stored.showEmailInput ?? false);
          setEmailInput(stored.emailInput ?? "");
          setPendingServiceType(stored.pendingServiceType);
          setServiceDueDate(stored.serviceDueDate ?? "");
          setSelectedAssignmentId(stored.selectedAssignmentId);
          setProgressValue(stored.progressValue ?? 0);
          setRequestDueDate(stored.requestDueDate ?? "");
          setShowAgentRequests(stored.showAgentRequests ?? false);
          // Restore selected items if they exist
          if (stored.selectedTicketId && clientTickets.length > 0) {
            const ticket = clientTickets.find((t) => t.id === stored.selectedTicketId);
            if (ticket) setSelectedTicket(ticket);
          }
          if (stored.selectedRequestId && projectRequests.length > 0) {
            const request = projectRequests.find((r) => r.id === stored.selectedRequestId);
            if (request) setSelectedRequest(request);
          }
          if (stored.selectedAgentRequestId && agentRequests.length > 0) {
            const request = agentRequests.find((r) => r.id === stored.selectedAgentRequestId);
            if (request) setSelectedAgentRequest(request);
          }
        }
      } catch (error) {
        if (__DEV__) {
          console.warn("Failed to load Admin UI state", error);
        }
      }
    };
    if (user?.email) {
      loadAdminUIState().catch(() => undefined);
    }
  }, [user?.email]);

  // Persist Admin UI state (debounced)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const state: AdminUIState = {
        activeTab,
        selectedUserId,
        selectedTicketId: selectedTicket?.id ?? null,
        replyMessage,
        selectedProjectId,
        progressUpdate,
        newProgress,
        invoiceTitle,
        invoiceAmount,
        invoiceProjectId,
        invoiceDueDate,
        invoiceFileUri,
        invoiceFileName,
        invoiceUserId,
        fileName,
        fileUri,
        fileProjectId,
        fileUserId,
        showEmailInput,
        emailInput,
        pendingServiceType,
        serviceDueDate,
        selectedAssignmentId,
        progressValue,
        selectedRequestId: selectedRequest?.id ?? null,
        requestDueDate,
        selectedAgentRequestId: selectedAgentRequest?.id ?? null,
        showAgentRequests
      };
      const key = getUserAdminUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [
    activeTab, selectedUserId, selectedTicket, replyMessage, selectedProjectId, progressUpdate, newProgress,
    invoiceTitle, invoiceAmount, invoiceProjectId, invoiceDueDate, invoiceFileUri, invoiceFileName, invoiceUserId,
    fileName, fileUri, fileProjectId, fileUserId, showEmailInput, emailInput, pendingServiceType, serviceDueDate,
    selectedAssignmentId, progressValue, selectedRequest, requestDueDate, selectedAgentRequest, showAgentRequests, user?.email
  ]);
  
  // Load service assignments on mount and when assignments change
  const loadAssignments = React.useCallback(async () => {
    try {
      // Try to fetch from backend first (for cross-device sync)
      const backendResponse = await api.getUserServiceAssignments(token);
      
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
        
        setServiceAssignments(backendAssignments);
        
        // Also sync to local storage for offline support
        await saveItem(StorageKeys.USER_SERVICE_ASSIGNMENTS, backendAssignments);
      } else {
        // Backend failed - fallback to local storage
        const assignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
        setServiceAssignments(assignments);
      }
    } catch (error) {
      // If backend call fails, use local storage as fallback
      if (__DEV__) {
        console.error("[loadAssignments] Exception caught, using local storage", error);
      }
      const assignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
      setServiceAssignments(assignments);
    }
  }, [token]);

  // Track if we've already shown the admin error to prevent spam
  const adminErrorShownRef = React.useRef(false);
  const has403ErrorRef = React.useRef(false);

  // Load all users
  const loadAllUsers = React.useCallback(async () => {
    if (!token) {
      return;
    }
    
    // Don't try to load if we've already gotten a 403 error
    if (has403ErrorRef.current) {
      return;
    }
    
    setIsLoadingUsers(true);
    try {
      const response = await api.fetchAllUsers(token);
      if (response.ok && response.data) {
        const users = response.data.users || [];
        setAllUsers(users);
        adminErrorShownRef.current = false; // Reset on success
        has403ErrorRef.current = false; // Reset on success
      } else {
        // Only show error once if it's a 403 (admin access required)
        if (response.status === 403) {
          has403ErrorRef.current = true; // Mark that we got a 403
          if (!adminErrorShownRef.current) {
            adminErrorShownRef.current = true;
            if (__DEV__) {
              console.error("❌ Admin: Failed to load users - Admin access required (403)");
            }
            Alert.alert(
              "Admin Access Required",
              "You don't have administrator privileges to access this feature.",
              [{ text: "OK" }]
            );
          }
        } else if (response.status === 502 || response.status === 503 || response.status === 504) {
          // Server errors (502 Bad Gateway, 503 Service Unavailable, 504 Gateway Timeout)
          // Don't show alert - just log and set empty users array
          if (__DEV__) {
            console.warn(`⚠️ Admin: Server temporarily unavailable (Status: ${response.status}). Users list may be empty.`);
          }
          setAllUsers([]); // Set empty array so UI doesn't break
          // Don't show alert for temporary server issues
        } else {
          // Other errors - silent for server errors
          if (__DEV__ && response.status < 500) {
            console.warn("⚠️ Admin: Failed to load users:", response.message, response.status);
          }
          // Only show alert if it's not a server error
          if (response.status < 500) {
            Alert.alert(
              "Error Loading Users",
              response.message || `Failed to load users. Please try again later.`,
              [{ text: "OK" }]
            );
          } else {
            // For 5xx errors, just log and set empty array
            setAllUsers([]);
          }
        }
      }
    } catch (error: any) {
      // Only show error once if it's a 403
      if (error?.status === 403) {
        has403ErrorRef.current = true; // Mark that we got a 403
        if (!adminErrorShownRef.current) {
          adminErrorShownRef.current = true;
          if (__DEV__) {
            console.error("❌ Admin: Error loading users - Admin access required (403)");
          }
          Alert.alert(
            "Admin Access Required",
            "You don't have administrator privileges to access this feature.",
            [{ text: "OK" }]
          );
        }
      } else {
        // Handle server errors (502, 503, 504) gracefully - don't show alert
        if (error?.status === 502 || error?.status === 503 || error?.status === 504) {
          if (__DEV__) {
            console.warn(`⚠️ Admin: Server temporarily unavailable (Status: ${error.status}). Users list may be empty.`);
          }
          setAllUsers([]); // Set empty array so UI doesn't break
          // Don't show alert for temporary server issues
        } else {
          if (__DEV__) {
            console.error("❌ Admin: Error loading users:", error);
          }
          // Only show alert for non-server errors
          if (!error?.status || error.status < 500) {
            Alert.alert(
              "Error Loading Users",
              error?.message || "An unexpected error occurred while loading users",
              [{ text: "OK" }]
            );
          } else {
            // For other 5xx errors, just log and set empty array
            setAllUsers([]);
          }
        }
      }
    } finally {
      setIsLoadingUsers(false);
    }
  }, [token]);

  // Handle user deletion
  const handleDeleteUser = React.useCallback(async (userIdToDelete: string) => {
    const userToDelete = allUsers.find(u => u.id === userIdToDelete);
    if (!userToDelete) {
      Alert.alert("Error", "User not found");
      return;
    }

    // Prevent self-deletion
    if (user?.id === userIdToDelete) {
      Alert.alert("Error", "You cannot delete your own account");
      return;
    }

    // Show confirmation dialog
    Alert.alert(
      "Delete User",
      `Are you sure you want to permanently delete ${userToDelete.name || userToDelete.email}?\n\nThis action will delete:\n• All user projects\n• All user tickets\n• All user files and invoices\n• All related data\n\nThis action cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setIsLoadingUsers(true);
              const response = await api.deleteUser(token, userIdToDelete);
              
              if (response.ok) {
                // Remove user from local state
                setAllUsers(prevUsers => prevUsers.filter(u => u.id !== userIdToDelete));
                
                // Clear selection if deleted user was selected
                if (selectedUserId === userIdToDelete) {
                  setSelectedUserId(null);
                  setInvoiceUserId("");
                  setFileUserId("");
                }
                
                Alert.alert("Success", "User deleted successfully");
                
                // Reload users list to ensure consistency
                await loadAllUsers();
              } else {
                let errorMessage = "Failed to delete user";
                if (response.message) {
                  errorMessage = response.message;
                } else if (response.status === 403) {
                  errorMessage = "You don't have permission to delete users";
                } else if (response.status === 400) {
                  errorMessage = "Cannot delete this user";
                } else if (response.status === 404) {
                  errorMessage = "User not found";
                }
                Alert.alert("Error", errorMessage);
              }
            } catch (error: any) {
              if (__DEV__) {
                console.error("Error deleting user:", error);
              }
              Alert.alert("Error", error?.message || "Failed to delete user. Please try again.");
            } finally {
              setIsLoadingUsers(false);
            }
          }
        }
      ]
    );
  }, [allUsers, user?.id, token, selectedUserId, loadAllUsers, setInvoiceUserId, setFileUserId]);

  // Load project requests from backend and local storage
  const loadProjectRequests = React.useCallback(async () => {
    try {
      // Try to fetch from backend first (for cross-device sync)
      const backendResponse = await api.getProjectRequests(token);

      if (backendResponse.ok && backendResponse.data?.requests) {
        // Use backend data if available
        const backendRequests = backendResponse.data.requests;
        const pendingRequests = backendRequests.filter((r: ProjectRequest) => r.status === "pending");
        
        setProjectRequests(pendingRequests);
        
        // Also sync to local storage for offline support
        await saveItem(StorageKeys.PROJECT_REQUESTS, backendRequests);
      } else {
        // Backend failed - log the reason and fallback to local storage
        if (__DEV__) {
          console.warn('[loadProjectRequests] Backend fetch failed, falling back to local storage:', {
            status: backendResponse.status,
            message: backendResponse.message,
            ok: backendResponse.ok,
            hasData: !!backendResponse.data
          });
        }

        // Fallback to local storage if backend fails
        const localRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
        const pendingLocalRequests = localRequests.filter(r => r.status === "pending");
        
        setProjectRequests(pendingLocalRequests);
      }
    } catch (error) {
      // If backend call fails, use local storage as fallback
      if (__DEV__) {
        console.error("[loadProjectRequests] Exception caught, using local storage", error);
      }
      const localRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
      setProjectRequests(localRequests.filter(r => r.status === "pending"));
    }
  }, [token]);

  // Load agent requests
  const loadAgentRequests = React.useCallback(async () => {
    // Try to fetch from server first
    const serverResponse = await api.getAgentRequests(token ?? null);
    if (serverResponse.ok && serverResponse.data?.requests) {
      const serverRequests = serverResponse.data.requests;
      // Save to local storage as backup
      await saveItem(StorageKeys.AGENT_REQUESTS, serverRequests);
      // Show only pending requests
      setAgentRequests(serverRequests.filter((r: AgentRequest) => r.status === "pending"));
    } else {
      // Fallback to local storage
      const requests = await getItem<AgentRequest[]>(StorageKeys.AGENT_REQUESTS) ?? [];
      setAgentRequests(requests.filter(r => r.status === "pending"));
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      loadAssignments();
      loadAllUsers();
      loadProjectRequests();
      loadAgentRequests();
    }
  }, [token]); // Only depend on token, not the callback functions

  // Reload agent requests, project requests, admin project history, and users when screen is focused
  useFocusEffect(
    React.useCallback(() => {
      if (token) {
        loadAgentRequests();
        loadProjectRequests();
        loadAdminProjectHistory();
        loadAllUsers(); // Refresh users list to catch newly registered users
      }
    }, [token]) // Only depend on token
  );
  
  // Reload history when switching to files or invoices tab to get latest URLs
  useEffect(() => {
    if (token && (activeTab === "files" || activeTab === "invoices")) {
      loadAdminProjectHistory();
    }
  }, [activeTab, token]);

  // Convert service assignments to Project objects for use in project selectors
  const serviceProjects = useMemo(() => {
    return serviceAssignments.map((assignment) => ({
      id: assignment.projectId,
      name: `${assignment.serviceType} - ${assignment.email}`,
      status: (assignment.progress || 0) >= 100 ? "Completed" as const : "Active" as const,
      progress: assignment.progress || 0,
      dueDate: assignment.dueDate || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      description: `${assignment.serviceType} project for ${assignment.email}`,
      tickets: [],
      files: []
    }));
  }, [serviceAssignments]);

  // Combine all project sources: service projects and dashboard projects (service projects first)
  // Remove duplicates by project ID to prevent duplicate keys
  const allProjectsForAdmin = useMemo(() => {
    const combined = [...serviceProjects, ...projects];
    const seen = new Set<string>();
    return combined.filter((project) => {
      if (seen.has(project.id)) {
        return false; // Skip duplicate
      }
      seen.add(project.id);
      return true;
    });
  }, [serviceProjects, projects]);

  // Helper function to find userId from email
  const findUserIdFromEmail = (email: string): string | null => {
    const normalizedEmail = email.toLowerCase().trim();
    
    // FIRST: Check allUsers from backend (most reliable source)
    const userFromBackend = allUsers.find((u) => u.email?.toLowerCase().trim() === normalizedEmail);
    if (userFromBackend && userFromBackend.id) {
      return String(userFromBackend.id);
    }
    
    // Check known mappings
    if (normalizedEmail === "guest@infinet.services") return "user-guest";
    if (normalizedEmail === "amirxtet@gmail.com") return "user-1";
    
    // Check users from project history and notifications
    const userSet = new Set<string>();
    userSet.add("user-1");
    userSet.add("user-guest");
    adminProjectHistory.forEach((item) => {
      if (item.userId) {
        userSet.add(String(item.userId));
      }
    });
    adminNotifications.forEach((notif) => {
      if (notif.userId) {
        userSet.add(notif.userId);
      }
    });
    
    // Try to match email pattern
    for (const userId of userSet) {
      const expectedEmail = userId === "user-guest" ? "guest@infinet.services" :
                           userId === "user-1" ? "amirxtet@gmail.com" :
                           `${userId}@infinet.services`;
      if (expectedEmail.toLowerCase() === normalizedEmail) {
        return userId;
      }
    }
    
    // If no match found, we'll still create notification but without userId
    // The notification system should handle this
    return null;
  };

  // Get list of users - prefer allUsers from API, fallback to extracted users
  const availableUsers = useMemo(() => {
    // If we have users from API, use those
    if (allUsers.length > 0) {
      return allUsers.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name || u.email
      }));
    }
    
    // Fallback: extract users from project history and notifications
    const userSet = new Set<string>();
    // Add known users
    userSet.add("user-1");
    userSet.add("user-guest");
    // Add users from project history
    adminProjectHistory.forEach((item) => {
      if (item.userId) {
        userSet.add(item.userId);
      }
    });
    // Add users from notifications
    adminNotifications.forEach((notif) => {
      if (notif.userId) {
        userSet.add(notif.userId);
      }
    });
    
    return Array.from(userSet).map((userId) => {
      const email = userId === "user-guest" ? "guest@infinet.services" :
                    userId === "user-1" ? "amirxtet@gmail.com" :
                    `${userId}@infinet.services`;
      const name = userId === "user-guest" ? "Guest User" :
                   userId === "user-1" ? "InfiNet Admin" :
                   `User ${userId}`;
      return { id: userId, email, name };
    });
  }, [allUsers, adminProjectHistory, adminNotifications]);
  
  // Client uploads state
  const [clientUploadedFiles, setClientUploadedFiles] = useState<Array<{
    id: string;
    name: string;
    url: string;
    projectId: string;
    projectName: string;
    userId: string;
    userName: string;
    userEmail: string;
    uploadedAt: string;
  }>>([]);
  const [clientUploadedInvoices, setClientUploadedInvoices] = useState<Array<{
    id: string;
    title: string;
    amount: string;
    url: string;
    projectId: string;
    projectName: string;
    userId: string;
    userName: string;
    userEmail: string;
    uploadedAt: string;
  }>>([]);

  const selectedProject = useMemo(
    () => allProjectsForAdmin.find((p) => p.id === selectedProjectId),
    [allProjectsForAdmin, selectedProjectId]
  );

  // Track missing user IDs to trigger a refresh
  const missingUserIdsRef = useRef<Set<string>>(new Set());
  
  // Load client tickets and uploads from project history and notifications
  useEffect(() => {
    
    // Create a map of userId to user info
    const userMap = new Map<string, { name: string; email: string }>();
    
    // FIRST: Populate userMap from allUsers (from API) - this has real user data
    allUsers.forEach((user) => {
      // Handle both number and string IDs
      const userIdStr = String(user.id);
      userMap.set(userIdStr, {
        name: user.name || user.email,
        email: user.email
      });
    });
    
    // Helper function to get user info
    const getUserInfo = (userId?: string | number) => {
      if (!userId) {
        return { name: "Unknown User", email: "unknown@infinet.services" };
      }
      const userIdStr = String(userId); // Convert to string for consistency
      
      if (userMap.has(userIdStr)) {
        const info = userMap.get(userIdStr)!;
        return info;
      }
      
      // Fallback: try to find in allUsers by ID (handle both number and string)
      const user = allUsers.find(u => String(u.id) === userIdStr || u.id === userId);
      if (user) {
        const info = { name: user.name || user.email, email: user.email };
        userMap.set(userIdStr, info);
        return info;
      }
      
      // If user not found, mark as missing and trigger a refresh if not already triggered
      if (!missingUserIdsRef.current.has(userIdStr)) {
        missingUserIdsRef.current.add(userIdStr);
        // Trigger a refresh of users list to catch newly registered users
        loadAllUsers().catch(() => undefined);
      }
      
      // Return placeholder with clear indication it's a placeholder
      // Don't use the userId as email - that's confusing
      const name = userIdStr === "user-guest" ? "Guest User" : 
                   userIdStr === "user-1" ? "InfiNet Admin" : 
                   `User (ID: ${userIdStr})`;
      const email = userIdStr === "user-guest" ? "guest@infinet.services" :
                    userIdStr === "user-1" ? "amirxtet@gmail.com" :
                    `loading...@infinet.services`; // Show "loading..." instead of userId
      const info = { name, email };
      userMap.set(userIdStr, info);
      return info;
    };
    
    // Extract user info from notifications (they have userId)
    adminNotifications.forEach((notif) => {
      if (notif.userId) {
        getUserInfo(notif.userId);
      }
    });
    
    // Extract user info from project history (they have userId)
    adminProjectHistory.forEach((item) => {
      if (item.userId) {
        getUserInfo(item.userId);
      }
    });

    // Convert project history to tickets, files, and invoices
    // Use a Map to track tickets by ID to prevent duplicates
    const ticketsMap = new Map<string, ClientTicket>();
    const files: Array<{
      id: string;
      name: string;
      url: string;
      projectId: string;
      projectName: string;
      userId: string;
      userName: string;
      userEmail: string;
      uploadedAt: string;
    }> = [];
    const invoiceList: Array<{
      id: string;
      title: string;
      amount: string;
      url: string;
      projectId: string;
      projectName: string;
      userId: string;
      userName: string;
      userEmail: string;
      uploadedAt: string;
    }> = [];

    // Helper function to normalize ticket ID for matching
    const normalizeTicketId = (id: string): string => {
      return String(id).split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-user-")[0].trim();
    };

    // Helper function to find ticket by ID (exact or normalized)
    const findTicket = (ticketId: string): ClientTicket | undefined => {
      const normalizedId = normalizeTicketId(ticketId);
      // Try exact match first
      if (ticketsMap.has(ticketId)) {
        return ticketsMap.get(ticketId);
      }
      if (ticketsMap.has(normalizedId)) {
        return ticketsMap.get(normalizedId);
      }
      // Try finding by normalized ID match
      for (const [id, ticket] of ticketsMap.entries()) {
        const ticketNormalizedId = normalizeTicketId(id);
        if (ticketNormalizedId === normalizedId || id === normalizedId || normalizedId === ticketNormalizedId) {
          return ticket;
        }
      }
      return undefined;
    };

    adminProjectHistory.forEach((item) => {
      const userInfo = getUserInfo(item.userId);
      const userName = userInfo.name;
      const userEmail = userInfo.email;
      // Look up project in both regular projects and service projects (use allProjectsForAdmin)
      const project = allProjectsForAdmin.find((p) => p.id === item.projectId);
      const projectName = project?.name || "Unknown Project";

      if (item.action === "Ticket Submitted") {
        const ticketId = item.id;
        // Check if ticket already exists
        if (!findTicket(ticketId)) {
          const ticket: ClientTicket = {
            id: ticketId,
            subject: item.input.subject || "No subject",
            message: item.input.message || item.summary || "No message",
            status: "Open",
            userId: item.userId || "",
            userName,
            userEmail,
            projectId: item.projectId || "",
            projectName,
            createdAt: item.timestamp,
            updatedAt: item.timestamp,
            replies: []
          };
          ticketsMap.set(ticketId, ticket);
        }
      } else if (item.action === "Ticket Closed by Admin" || item.action === "Ticket Closed by User") {
        // Update ticket status to Resolved when closed
        const ticketId = item.input?.ticketId || item.id;
        const baseTicketId = normalizeTicketId(ticketId);
        const ticket = findTicket(ticketId) || findTicket(baseTicketId);
        
        if (ticket) {
          ticket.status = "Resolved";
          ticket.updatedAt = item.timestamp;
        }
      } else if (item.action === "Ticket Reply from Admin" || item.action === "Ticket Reply from User" || item.action === "Ticket Reply") {
        // Find the ticket this reply belongs to
        const ticketId = item.input?.ticketId || item.id;
        const baseTicketId = normalizeTicketId(ticketId);
        
        // Determine sender role based on action
        const senderRole = item.action === "Ticket Reply from Admin" ? "admin" : "client";
        
        // Try to find the ticket
        let ticket = findTicket(ticketId) || findTicket(baseTicketId);
        
        if (ticket) {
          // Add reply to existing ticket - preserve projectName and message
          if (!ticket.replies) {
            ticket.replies = [];
          }
          // Check if reply already exists to avoid duplicates
          const replyExists = ticket.replies.some((r) => r.id === item.id);
          if (!replyExists) {
            ticket.replies.push({
              id: item.id,
              ticketId: ticket.id,
              message: item.input?.message || item.summary || "No message",
              senderId: item.userId || "",
              senderName: userName,
              senderRole: senderRole,
              timestamp: item.timestamp
            });
            // Update ticket's updatedAt to reflect the reply
            ticket.updatedAt = item.timestamp;
          }
        } else {
          // If ticket not found, check if we should create a placeholder
          // Only create if we have enough info (projectId and originalMessage)
          if (item.projectId && item.input?.originalMessage) {
            const originalProject = allProjectsForAdmin.find((p) => p.id === item.projectId);
            const originalProjectName = originalProject?.name || "Unknown Project";
            
            // Check again if ticket was added in the meantime
            ticket = findTicket(baseTicketId);
            if (!ticket) {
              const placeholderTicket: ClientTicket = {
                id: baseTicketId,
                subject: item.input?.subject || "Ticket (from reply)",
                message: item.input?.originalMessage || "Original message not available",
                status: "Open",
                userId: item.userId || "",
                userName,
                userEmail,
                projectId: item.projectId || "",
                projectName: originalProjectName,
                createdAt: item.timestamp,
                updatedAt: item.timestamp,
                replies: [{
                  id: item.id,
                  ticketId: baseTicketId,
                  message: item.input?.message || item.summary || "No message",
                  senderId: item.userId || "",
                  senderName: userName,
                  senderRole: senderRole,
                  timestamp: item.timestamp
                }]
              };
              ticketsMap.set(baseTicketId, placeholderTicket);
            }
          }
        }
      } else if (item.action === "File Uploaded") {
        // Check multiple possible URL locations (same as ProjectsScreen)
        let fileUrl = item.input.fileUri || item.input?.uri || item.input?.file?.uri || "";
        
        // Also check project.files for server URL if fileUri is missing or is a file:// URL
        if (!fileUrl || fileUrl.startsWith("file://")) {
          const project = allProjectsForAdmin.find((p) => p.id === item.projectId);
          if (project?.files) {
            // Try to find matching file by ID or name
            const fileName = item.input.fileName || "";
            const matchingFile = project.files.find((f: any) => 
              f.id === item.id || 
              f.name === fileName || 
              (fileName && f.name?.includes(fileName)) ||
              (fileName && fileName.includes(f.name))
            );
            if (matchingFile?.url && !matchingFile.url.startsWith("file://")) {
              fileUrl = matchingFile.url;
            }
          }
        }
        
        files.push({
          id: item.id,
          name: item.input.fileName || "Unknown file",
          url: fileUrl,
          projectId: item.projectId || "",
          projectName,
          userId: item.userId || "",
          userName,
          userEmail,
          uploadedAt: item.timestamp
        });
      } else if (item.action === "Invoice/Receipt Uploaded") {
        // Check multiple possible URL locations (same as ProjectsScreen)
        let invoiceUrl = item.input.uri || item.input?.fileUri || item.input?.file?.uri || "";
        
        // Also check project.files for server URL if uri is missing or is a file:// URL
        if (!invoiceUrl || invoiceUrl.startsWith("file://")) {
          const project = allProjectsForAdmin.find((p) => p.id === item.projectId);
          if (project?.files) {
            // Try to find matching invoice file by name or ID
            const invoiceTitle = item.input.title || "";
            const matchingInvoice = project.files.find((f: any) => 
              f.id === item.id || 
              f.name === invoiceTitle ||
              (invoiceTitle && f.name?.includes(invoiceTitle)) ||
              (invoiceTitle && invoiceTitle.includes(f.name))
            );
            if (matchingInvoice?.url && !matchingInvoice.url.startsWith("file://")) {
              invoiceUrl = matchingInvoice.url;
            }
          }
        }
        
        invoiceList.push({
          id: item.id,
          title: item.input.title || "Unknown invoice",
          amount: item.input.amount || "0",
          url: invoiceUrl,
          projectId: item.projectId || "",
          projectName,
          userId: item.userId || "",
          userName,
          userEmail,
          uploadedAt: item.timestamp
        });
      }
    });

    // Also check notifications for tickets (in case they're stored there)
    adminNotifications.forEach((notif) => {
      if (notif.type === "Ticket" && notif.source === "projects") {
        const ticketId = notif.ticketId || notif.id;
        // Check if ticket already exists (by exact ID or normalized ID)
        const existingTicket = findTicket(ticketId);
        if (!existingTicket) {
          const userInfo = getUserInfo(notif.userId);
          const userName = userInfo.name;
          const userEmail = userInfo.email;
          const project = allProjectsForAdmin.find((p) => p.id === notif.projectId);
          const projectName = project?.name || "Unknown Project";
          
          const ticket: ClientTicket = {
            id: ticketId,
            subject: notif.title.replace("New ", "").replace(" Submitted", ""),
            message: notif.description,
            status: "Open",
            userId: notif.userId || "",
            userName,
            userEmail,
            projectId: notif.projectId || "",
            projectName,
            createdAt: notif.timestamp,
            updatedAt: notif.timestamp,
            replies: []
          };
          ticketsMap.set(ticketId, ticket);
        }
      }
    });

    // Convert Map to array and sort
    const tickets = Array.from(ticketsMap.values());
    setClientTickets(tickets.sort((a, b) => 
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ));
    setClientUploadedFiles(files.sort((a, b) => 
      new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
    ));
    setClientUploadedInvoices(invoiceList.sort((a, b) => 
      new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
    ));
    // Clear missing user IDs after processing (they'll be re-added if still missing after refresh)
    missingUserIdsRef.current.clear();
  }, [adminProjectHistory, adminNotifications, allProjectsForAdmin, allUsers, loadAllUsers]);

  const handleReplyToTicket = async () => {
    if (!selectedTicket || !replyMessage.trim()) {
      Alert.alert("Missing reply", "Please enter a reply message.");
      return;
    }
    
    // TODO: Send reply via API
    Alert.alert("Reply sent", "Your reply has been sent to the client.");
    
    // CRITICAL: Add reply to project history so it shows in user's Projects page Tickets section
    // Extract the base ticket ID (remove any suffixes like "-reply-xxx" that might have been added)
    const baseTicketId = selectedTicket.id.split("-reply-")[0].split("-admin-")[0];
    
    // Ensure userId is a string for consistency
    const targetTicketUserId = selectedTicket.userId ? String(selectedTicket.userId) : undefined;
    if (__DEV__) {
      console.log("[AdminScreen] Creating ticket reply history entry:", {
        action: "Ticket Reply from Admin",
        userId: targetTicketUserId,
        selectedTicketUserId: selectedTicket.userId,
        selectedTicketUserIdType: typeof selectedTicket.userId,
        projectId: selectedTicket.projectId
      });
    }
    const replyHistoryEntry: ProjectHistoryItem = {
      id: `ticket-reply-${Date.now()}`,
      action: "Ticket Reply from Admin",
      input: {
        ticketId: baseTicketId, // Use base ticket ID to match with original ticket
        subject: selectedTicket.subject,
        message: replyMessage,
        originalMessage: selectedTicket.message
      },
      output: {},
      timestamp: new Date().toISOString(),
      summary: `Admin replied to ticket: ${selectedTicket.subject}`,
      userId: targetTicketUserId, // Target user's ID (as string)
      projectId: selectedTicket.projectId || ""
    };
    await appendProjectHistory(replyHistoryEntry);
    
    // Create notification for client (no source field so it shows in profile notifications)
    const notification = {
      id: `ticket-reply-${Date.now()}`,
      type: "Ticket" as const,
      title: "New Reply to Your Ticket",
      description: `Admin replied to: ${selectedTicket.subject}`,
      timestamp: new Date().toISOString(),
      read: false,
      userId: selectedTicket.userId,
      userEmail: selectedTicket.userEmail, // Add userEmail for push notification lookup
      ticketId: selectedTicket.id,
      projectId: selectedTicket.projectId
      // No source field - this makes it show in profileNotifications
    };
    await pushNotification(notification);
    
    setReplyMessage("");
    setSelectedTicket(null);
  };

  const handleCloseTicket = async (ticket: ClientTicket) => {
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
            const baseTicketId = ticket.id.split("-reply-")[0].split("-admin-")[0].split("-file-")[0].split("-user-")[0].split("-close-")[0].trim();
            
            // Add to project history to track ticket closure
            const closeHistoryEntry: ProjectHistoryItem = {
              id: `ticket-close-admin-${Date.now()}`,
              action: "Ticket Closed by Admin",
              input: {
                ticketId: baseTicketId, // Use base ticket ID to ensure matching works
                subject: ticket.subject,
                previousStatus: ticket.status
              },
              output: {
                newStatus: "Resolved"
              },
              timestamp: new Date().toISOString(),
              summary: `Admin closed ticket: ${ticket.subject}`,
              userId: ticket.userId,
              projectId: ticket.projectId || ""
            };
            await appendProjectHistory(closeHistoryEntry);
            
            // Update the ticket status locally
            setSelectedTicket({
              ...ticket,
              status: "Resolved" as const
            });
            
            // Update the ticket in the list
            setClientTickets(prevTickets => 
              prevTickets.map(t => 
                t.id === ticket.id || t.id === baseTicketId
                  ? { ...t, status: "Resolved" as const }
                  : t
              )
            );
            
            Alert.alert("Ticket Closed", "The ticket has been closed successfully.");
          }
        }
      ]
    );
  };

  const handleAssignService = (serviceType: ServiceType) => {
    setPendingServiceType(serviceType);
    setEmailInput("");
    setServiceDueDate("");
    setShowEmailInput(true);
  };

  const handleConfirmServiceAssignment = async () => {
    if (isAssigning) {
      return;
    }
    
    try {
      setIsAssigning(true);
      
      if (!pendingServiceType) {
        Alert.alert("Error", "Please select a service type first.");
        setIsAssigning(false);
        return;
      }
      
      if (!emailInput || !emailInput.trim()) {
        Alert.alert("Error", "Please enter a valid email address.");
        setIsAssigning(false);
        return;
      }
      
      const userEmail = emailInput.trim().toLowerCase();
      
      // Allow multiple assignments of the same service to the same user
      // Each assignment will have a unique projectId
      
      // Validate due date format if provided
      let finalDueDate = serviceDueDate.trim();
      if (finalDueDate) {
        const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRegex.test(finalDueDate)) {
          Alert.alert("Invalid Date Format", "Please enter the due date in YYYY-MM-DD format (e.g., 2024-12-31).");
          setIsAssigning(false);
          return;
        }
        // Validate that it's a valid date
        const date = new Date(finalDueDate);
        if (isNaN(date.getTime())) {
          Alert.alert("Invalid Date", "Please enter a valid date.");
          setIsAssigning(false);
          return;
        }
      }
      
      // Generate a unique project ID for this service assignment
      const projectId = `service-${pendingServiceType.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;
      
      // Default due date to 90 days from now if not provided
      const defaultDueDate = finalDueDate || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      
      // Create new assignment
      const newAssignment: UserServiceAssignment = {
        email: userEmail,
        serviceType: pendingServiceType,
        assignedAt: new Date().toISOString(),
        projectId,
        progress: 0, // Initialize progress to 0
        dueDate: defaultDueDate
      };
      
      // Save to storage
      const updatedAssignments = [...serviceAssignments, newAssignment];
      
      try {
        await saveItem(StorageKeys.USER_SERVICE_ASSIGNMENTS, updatedAssignments);
      } catch (saveError) {
        throw saveError;
      }
      
      // Verify it was saved and reload
      const savedAssignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
      
      if (savedAssignments.length === 0) {
        Alert.alert("Error", "Failed to save assignment. Please try again.");
        setIsAssigning(false);
        return;
      }
      
      setServiceAssignments(savedAssignments);
      
      // Force a reload to ensure UI updates
      await loadAssignments();
      
      // Sync service assignment to backend so it appears in user's Projects page
      const assignmentResponse = await api.createUserServiceAssignment({
        userEmail: newAssignment.email,
        serviceType: newAssignment.serviceType,
        projectId: newAssignment.projectId,
        progress: newAssignment.progress,
        dueDate: newAssignment.dueDate,
        assignedAt: newAssignment.assignedAt
      }, token);
      
      if (__DEV__) {
        console.log('[AdminScreen] Service assignment creation response:', {
          ok: assignmentResponse.ok,
          success: assignmentResponse.data?.success,
          message: assignmentResponse.message,
          assignment: (assignmentResponse.data as any)?.assignment,
          status: assignmentResponse.status
        });
      }
      
      if (!assignmentResponse.ok) {
        if (__DEV__) {
          console.error('[AdminScreen] Failed to create service assignment:', assignmentResponse.message);
        }
        Alert.alert("Warning", "Project assigned but failed to sync to backend. User may need to refresh to see the project.");
      }
      
      // Find userId from email to create notification
      const targetUserId = findUserIdFromEmail(userEmail);
      
      // Create notification for the user (no source field so it shows in profile notifications)
      // Store both userId and userEmail - if userId is not found, we'll match by email when user logs in
      const notification = {
        id: `service-assigned-${Date.now()}`,
        type: "Project" as const,
        title: "New Service Assigned",
        description: `Your ${pendingServiceType} project has been assigned. You can now track progress, submit tickets, and manage files.`,
        timestamp: new Date().toISOString(),
        read: false,
        userId: targetUserId || undefined, // Set to target user's ID if found
        userEmail: userEmail, // Always store email for matching
        projectId: projectId
        // No source field - this makes it show in profileNotifications and Projects page
      };
      
      await pushNotification(notification);
      
      Alert.alert("Service Assigned", `${pendingServiceType} has been assigned to ${userEmail}.`);
      
      setShowEmailInput(false);
      setEmailInput("");
      setServiceDueDate("");
      setPendingServiceType(null);
      setIsAssigning(false);
    } catch (error) {
      Alert.alert("Error", `Failed to assign service: ${error instanceof Error ? error.message : "Unknown error"}`);
      setIsAssigning(false);
    }
  };

  const handleCancelServiceAssignment = () => {
    setShowEmailInput(false);
    setEmailInput("");
    setServiceDueDate("");
    setPendingServiceType(null);
  };

  const handleSelectAssignment = (assignment: UserServiceAssignment) => {
    setSelectedAssignmentId(assignment.projectId);
    setProgressValue(assignment.progress || 0);
  };

  const handleUpdateServiceProgress = async () => {
    if (!selectedAssignmentId) {
      Alert.alert("Error", "Please select a service assignment.");
      return;
    }

    const assignment = serviceAssignments.find((a) => a.projectId === selectedAssignmentId);
    if (!assignment) {
      Alert.alert("Error", "Assignment not found.");
      return;
    }

    try {
      // Update the assignment in the backend first
      const updateResponse = await api.createUserServiceAssignment({
        userEmail: assignment.email,
        serviceType: assignment.serviceType,
        projectId: assignment.projectId,
        progress: progressValue,
        dueDate: assignment.dueDate,
        assignedAt: assignment.assignedAt
      }, token);

      if (!updateResponse.ok) {
        Alert.alert("Error", `Failed to update progress: ${updateResponse.message || "Unknown error"}`);
        return;
      }

      // Update local storage
      const updatedAssignments = serviceAssignments.map((a) =>
        a.projectId === selectedAssignmentId
          ? { ...a, progress: progressValue }
          : a
      );

      await saveItem(StorageKeys.USER_SERVICE_ASSIGNMENTS, updatedAssignments);
      setServiceAssignments(updatedAssignments);

      // Get target user ID for history entry and notification
      // Ensure allUsers is loaded first
      if (allUsers.length === 0) {
        await loadAllUsers();
      }
      const targetUserId = findUserIdFromEmail(assignment.email);
      const targetUserIdStr = targetUserId ? String(targetUserId) : undefined; // Backend will find by email if undefined

      // Use a single timestamp and ID for both history entry and notification to prevent duplicates
      const now = Date.now();
      const timestamp = new Date().toISOString();
      const uniqueId = `progress-update-${selectedAssignmentId}-${now}`;

      // Create project history entry for progress update
      const progressHistoryEntry: ProjectHistoryItem = {
        id: uniqueId,
        action: "Progress Update",
        input: {
          progress: String(progressValue),
          previousProgress: String(assignment.progress || 0),
          serviceType: assignment.serviceType
        },
        output: {},
        timestamp: timestamp,
        summary: `Project progress updated to ${progressValue}%`,
        userId: targetUserIdStr,
        projectId: assignment.projectId
      };
      await appendProjectHistory(progressHistoryEntry);

      // Create notification for the user (use same ID as history entry to prevent duplicates)
      const completionMessage = progressValue >= 100 
        ? `Your ${assignment.serviceType} project has been completed! 🎉`
        : `${assignment.serviceType}: ${progressValue}%`;
      
      const notification = {
        id: uniqueId, // Use same ID as history entry
        type: "Project" as const,
        title: progressValue >= 100 ? "Project Completed" : "Progress Update",
        description: completionMessage,
        timestamp: timestamp,
        read: false,
        userId: targetUserIdStr, // May be undefined if user not found - backend will use userEmail
        userEmail: assignment.email.toLowerCase().trim(), // Ensure lowercase and trimmed for matching
        projectId: assignment.projectId,
        source: "projects" as const
      };
      await pushNotification(notification);

      Alert.alert("Success", `Progress updated to ${progressValue}% for ${assignment.serviceType}.`);
      setSelectedAssignmentId(null);
      setProgressValue(0);
      
      // Reload assignments to ensure UI is updated
      await loadAssignments();
    } catch (error: any) {
      if (__DEV__) {
        console.error("Error updating progress:", error);
      }
      Alert.alert("Error", `Failed to update progress: ${error.message || "Unknown error"}`);
    }
  };

  const handleProgressChange = (value: number) => {
    // Round to nearest 5%
    const rounded = Math.round(value / 5) * 5;
    const clamped = Math.max(0, Math.min(100, rounded));
    setProgressValue(clamped);
  };

  const handleConfirmProjectRequest = async (request: ProjectRequest) => {
    if (!requestDueDate.trim()) {
      Alert.alert("Missing Date", "Please enter a due date for this project.");
      return;
    }

    try {
      const projectId = `service-${request.serviceType.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;
      
      // Update request status to confirmed in backend
      const backendResponse = await api.updateProjectRequest(
        request.id,
        {
          status: "confirmed",
          confirmedAt: new Date().toISOString(),
          projectId
        },
        token
      );
      
      // Update request status to confirmed in local storage
      const allRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
      const updatedRequests = allRequests.map((r) => {
        if (r.id === request.id) {
          return {
            ...r,
            status: "confirmed" as const,
            confirmedAt: new Date().toISOString(),
            projectId
          };
        }
        return r;
      });
      await saveItem(StorageKeys.PROJECT_REQUESTS, updatedRequests);

      // Create service assignment
      const assignment: UserServiceAssignment = {
        email: request.contactEmail,
        serviceType: request.serviceType,
        assignedAt: new Date().toISOString(),
        projectId: projectId,
        progress: 0,
        dueDate: requestDueDate
      };

      if (__DEV__) {
        console.log('[AdminScreen] Creating service assignment:', {
          email: assignment.email,
          emailTrimmed: assignment.email?.trim(),
          emailLower: assignment.email?.toLowerCase().trim(),
          serviceType: assignment.serviceType,
          projectId: assignment.projectId,
          requestContactEmail: request.contactEmail,
          requestUserId: request.userId
        });
      }

      // Sync service assignment to backend
      const assignmentResponse = await api.createUserServiceAssignment({
        userEmail: assignment.email,
        serviceType: assignment.serviceType,
        projectId: assignment.projectId,
        progress: assignment.progress,
        dueDate: assignment.dueDate,
        assignedAt: assignment.assignedAt
      }, token);
      
      if (__DEV__) {
        console.log('[AdminScreen] Service assignment creation response:', {
          ok: assignmentResponse.ok,
          success: assignmentResponse.data?.success,
          message: assignmentResponse.message,
          assignment: (assignmentResponse.data as any)?.assignment,
          status: assignmentResponse.status
        });
      }
      
      if (!assignmentResponse.ok) {
        if (__DEV__) {
          console.error('[AdminScreen] Failed to create service assignment:', assignmentResponse.message);
        }
        Alert.alert("Warning", "Project confirmed but failed to sync assignment to backend. User may need to refresh.");
      }

      // Also save to local storage for offline support
      const existingAssignments = await getItem<UserServiceAssignment[]>(StorageKeys.USER_SERVICE_ASSIGNMENTS) ?? [];
      await saveItem(StorageKeys.USER_SERVICE_ASSIGNMENTS, [...existingAssignments, assignment]);

      // Create notification for user
      const notification = {
        id: `project-confirmed-${Date.now()}`,
        type: "Project" as const,
        title: "Project Confirmed!",
        description: `Your ${request.serviceType} project "${request.projectName}" has been confirmed and is now In Progress.`,
        timestamp: new Date().toISOString(),
        read: false,
        userId: request.userId,
        userEmail: request.contactEmail,
        projectId: assignment.projectId
      };
      await pushNotification(notification);

      // Create project history entry for the user
      // Ensure userId is a string for consistency
      const targetUserId = request.userId ? String(request.userId) : undefined;
      if (__DEV__) {
        console.log("[AdminScreen] Creating project history entry:", {
          action: "Project Confirmed",
          userId: targetUserId,
          requestUserId: request.userId,
          requestUserIdType: typeof request.userId,
          projectId: assignment.projectId
        });
      }
      const historyEntry = {
        id: `project-confirmed-${request.id}-${Date.now()}`,
        action: "Project Confirmed",
        input: {
          serviceType: request.serviceType,
          projectName: request.projectName,
          projectId: assignment.projectId
        },
        output: {
          status: "confirmed",
          dueDate: requestDueDate
        },
        timestamp: new Date().toISOString(),
        summary: `Your ${request.serviceType} project "${request.projectName}" has been confirmed and is now In Progress.`,
        userId: targetUserId,
        projectId: assignment.projectId,
        hiddenFromHistory: false
      };
      await appendProjectHistory(historyEntry);

      // Reload requests
      await loadProjectRequests();
      await loadAssignments();

      Alert.alert("Project Confirmed", `The ${request.serviceType} project has been confirmed and assigned.`);
      setSelectedRequest(null);
      setRequestDueDate("");
    } catch (error) {
      if (__DEV__) {
        console.error("Failed to confirm project request:", error);
      }
      Alert.alert("Error", "Failed to confirm project request. Please try again.");
    }
  };

  const handleDeclineProjectRequest = async (request: ProjectRequest) => {
    Alert.alert(
      "Decline Project Request",
      "Are you sure you want to decline this project request?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Decline",
          style: "destructive",
          onPress: async () => {
            try {
              // Update request status to declined in backend
              await api.updateProjectRequest(
                request.id,
                {
                  status: "declined",
                  declinedAt: new Date().toISOString()
                },
                token
              );
              
              // Update request status to declined in local storage
              const allRequests = await getItem<ProjectRequest[]>(StorageKeys.PROJECT_REQUESTS) ?? [];
              const updatedRequests = allRequests.map((r) => {
                if (r.id === request.id) {
                  return {
                    ...r,
                    status: "declined" as const,
                    declinedAt: new Date().toISOString()
                  };
                }
                return r;
              });
              await saveItem(StorageKeys.PROJECT_REQUESTS, updatedRequests);

              // Create notification for user
              const notification = {
                id: `project-declined-${Date.now()}`,
                type: "Project" as const,
                title: "Project Request Declined",
                description: `Thank you for your interest! Unfortunately, we're unable to proceed with your ${request.serviceType} project "${request.projectName}" at this time. We hope to work with you in the future!`,
                timestamp: new Date().toISOString(),
                read: false,
                userId: request.userId,
                userEmail: request.contactEmail
              };
              await pushNotification(notification);

              // Reload requests
              await loadProjectRequests();

              Alert.alert("Request Declined", "The project request has been declined and the user has been notified.");
              setSelectedRequest(null);
            } catch (error) {
              if (__DEV__) {
                console.error("Failed to decline project request:", error);
              }
              Alert.alert("Error", "Failed to decline project request. Please try again.");
            }
          }
        }
      ]
    );
  };

  // Pan responder for dragging the slider
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        // User started dragging
      },
      onPanResponderMove: (evt, gestureState) => {
        if (sliderWidth > 0) {
          const x = evt.nativeEvent.locationX;
          const percentage = (x / sliderWidth) * 100;
          handleProgressChange(percentage);
        }
      },
      onPanResponderRelease: () => {
        // User finished dragging
      }
    })
  ).current;

  const handleUpdateProgress = async () => {
    if (!selectedProjectId) {
      Alert.alert("Missing info", "Please select a project.");
      return;
    }
    
    const progressValue = parseInt(newProgress) || selectedProject?.progress || 0;
    if (progressValue < 0 || progressValue > 100) {
      Alert.alert("Invalid progress", "Progress must be between 0 and 100.");
      return;
    }
    
    // Find the service assignment for this project
    const assignment = serviceAssignments.find((a) => a.projectId === selectedProjectId);
    if (!assignment) {
      Alert.alert("Error", "Service assignment not found for this project.");
      return;
    }

    try {
      if (!token) {
        Alert.alert("Error", "Authentication required.");
        return;
      }

      // Update the assignment in the backend
      const updateResponse = await api.createUserServiceAssignment({
        userEmail: assignment.email,
        serviceType: assignment.serviceType,
        projectId: assignment.projectId,
        progress: progressValue,
        dueDate: assignment.dueDate,
        assignedAt: assignment.assignedAt
      }, token);

      if (!updateResponse.ok) {
        Alert.alert("Error", `Failed to update progress: ${updateResponse.message || "Unknown error"}`);
        return;
      }

      // Update local storage
      const updatedAssignments = serviceAssignments.map((a) =>
        a.projectId === selectedProjectId
          ? { ...a, progress: progressValue }
          : a
      );

      await saveItem(StorageKeys.USER_SERVICE_ASSIGNMENTS, updatedAssignments);
      setServiceAssignments(updatedAssignments);

      // Get target user ID for history entry and notification
      // Ensure allUsers is loaded first
      if (allUsers.length === 0) {
        await loadAllUsers();
      }
      const targetUserId = findUserIdFromEmail(assignment.email);
      const targetUserIdStr = targetUserId ? String(targetUserId) : undefined; // Backend will find by email if undefined

      // Use a single timestamp and ID for both history entry and notification to prevent duplicates
      const now = Date.now();
      const timestamp = new Date().toISOString();
      const uniqueId = `progress-update-${selectedProjectId}-${now}`;

      // Create project history entry for progress update
      const progressInput: Record<string, string> = {
        progress: String(progressValue),
        previousProgress: String(assignment.progress || 0),
        serviceType: assignment.serviceType
      };
      if (progressUpdate.trim()) {
        progressInput.message = progressUpdate.trim();
      }
      const progressHistoryEntry: ProjectHistoryItem = {
        id: uniqueId, // Use same ID as notification
        action: "Progress Update",
        input: progressInput,
        output: {},
        timestamp: timestamp,
        summary: progressUpdate.trim() || `Project progress updated to ${progressValue}%`,
        userId: targetUserIdStr,
        projectId: assignment.projectId
      };
      await appendProjectHistory(progressHistoryEntry);

      // Create notification for the user (use same ID as history entry to prevent duplicates)
      const completionMessage = progressValue >= 100 
        ? `Your ${assignment.serviceType} project has been completed! 🎉${progressUpdate.trim() ? `\n\n${progressUpdate}` : ''}`
        : `${selectedProject?.name || assignment.serviceType}: ${progressValue}%${progressUpdate.trim() ? ` - ${progressUpdate}` : ''}`;
      
      const notification = {
        id: uniqueId, // Use same ID as history entry
        type: "Project" as const,
        title: progressValue >= 100 ? "Project Completed" : "Progress Update",
        description: completionMessage,
        timestamp: timestamp,
        read: false,
        userId: targetUserIdStr, // May be undefined if user not found - backend will use userEmail
        userEmail: assignment.email.toLowerCase().trim(), // Ensure lowercase and trimmed for matching
        projectId: assignment.projectId,
        source: "projects" as const
      };
      
      // Push notification (this will sync to backend automatically)
      await pushNotification(notification);

      Alert.alert("Success", `Progress updated to ${progressValue}% for ${assignment.serviceType}.`);
      setProgressUpdate("");
      setNewProgress("");
      
      // Reload assignments to ensure UI is updated
      await loadAssignments();
    } catch (error: any) {
      if (__DEV__) {
        console.error("Error updating progress:", error);
      }
      Alert.alert("Error", `Failed to update progress: ${error.message || "Unknown error"}`);
    }
  };

  const handleSelectInvoiceFile = async () => {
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
        setInvoiceFileName(name);
        setInvoiceFileUri(uri);
        if (!invoiceTitle.trim()) {
          setInvoiceTitle(name);
        }
      }
    } catch (error) {
      Alert.alert("Error", "Failed to pick file. Please try again.");
    }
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
        setFileName(name);
        setFileUri(uri);
      }
    } catch (error) {
      Alert.alert("Error", "Failed to pick file. Please try again.");
    }
  };

  const handleUploadInvoice = async () => {
    if (!invoiceTitle.trim() || !invoiceAmount.trim() || !invoiceProjectId || !invoiceDueDate || !invoiceFileUri || !invoiceUserId) {
      Alert.alert("Missing info", "Please fill all invoice fields including selecting a file and user.");
      return;
    }
    
    // Security: Validate file type
    const invoiceFileNameForValidation = invoiceFileName || invoiceFileUri.split('/').pop() || invoiceTitle;
    if (!validateFileType(invoiceFileNameForValidation, ALLOWED_INVOICE_EXTENSIONS)) {
      Alert.alert(
        "Invalid File Type",
        `Only the following file types are allowed: ${ALLOWED_INVOICE_EXTENSIONS.join(', ')}`,
        [{ text: "OK" }]
      );
      return;
    }
    
    // Security: Check file size before upload
    try {
      const fileInfo = await FileSystem.getInfoAsync(invoiceFileUri);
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
    
    const selectedProjectForInvoice = allProjectsForAdmin.find((p) => p.id === invoiceProjectId);
    
    try {
      // Read file as base64
      let receiptBase64: string | undefined;
      try {
        receiptBase64 = await FileSystem.readAsStringAsync(invoiceFileUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
      } catch (readError) {
        if (__DEV__) {
          console.warn("Failed to read invoice file as base64:", readError);
        }
      }
      
      // Upload to backend API
      const uploadResponse = await api.uploadInvoice(token, {
        projectId: invoiceProjectId,
        title: invoiceTitle,
        amount: invoiceAmount,
        currency: "USD",
        issuedOn: new Date().toISOString().split("T")[0],
        dueOn: invoiceDueDate,
        receiptData: receiptBase64,
        receiptUri: invoiceFileUri
      });
      
      // Get the server URL from response (or construct it if needed)
      let serverReceiptUrl = uploadResponse.data?.receiptUrl || invoiceFileUri;
      
      // If URL is relative (starts with /uploads/), prepend backend URL
      if (serverReceiptUrl.startsWith("/uploads/")) {
        serverReceiptUrl = `${MAIN_BACKEND_URL}${serverReceiptUrl}`;
      }
      
      // Ensure userId is a string for consistency
      const targetInvoiceUserId = invoiceUserId ? String(invoiceUserId) : undefined;
      if (__DEV__) {
        console.log("[AdminScreen] Creating invoice history entry:", {
          action: "Invoice Uploaded by Admin",
          userId: targetInvoiceUserId,
          invoiceUserId: invoiceUserId,
          invoiceUserIdType: typeof invoiceUserId,
          projectId: invoiceProjectId
        });
      }
      // Add to project history so it shows in user's Projects page
      const historyEntry: ProjectHistoryItem = {
        id: `admin-invoice-${Date.now()}`,
        action: "Invoice Uploaded by Admin",
        input: {
          title: invoiceTitle,
          amount: invoiceAmount,
          uri: serverReceiptUrl, // Use server URL, not local URI
          project: selectedProjectForInvoice?.name || ""
        },
        output: {},
        timestamp: new Date().toISOString(),
        summary: `Admin uploaded invoice: ${invoiceTitle} - $${invoiceAmount}`,
        userId: targetInvoiceUserId, // Target user's ID (as string)
        projectId: invoiceProjectId
      };
      await appendProjectHistory(historyEntry);
      
      // Create notification (no source field so it shows in profile notifications)
      const notification = {
        id: `invoice-upload-${Date.now()}`,
        type: "Invoice" as const,
        title: "New Invoice Available",
        description: `${invoiceTitle} - $${invoiceAmount}`,
        timestamp: new Date().toISOString(),
        read: false,
        projectId: invoiceProjectId,
        userId: invoiceUserId
        // No source field - this makes it show in profileNotifications
      };
      await pushNotification(notification);
      
      Alert.alert("Invoice uploaded", "Invoice has been uploaded to the project.");
      
      setInvoiceTitle("");
      setInvoiceAmount("");
      setInvoiceProjectId("");
      setInvoiceDueDate("");
      setInvoiceFileUri(null);
      setInvoiceFileName("");
      setInvoiceUserId("");
    } catch (error) {
      if (__DEV__) {
        console.error("Failed to upload invoice:", error);
      }
      Alert.alert("Error", "Failed to upload invoice. Please try again.");
    }
  };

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
        fileUri = `${MAIN_BACKEND_URL}${fileUri}`;
      }
      
      // Check if it's a local file URI (file://) or remote URL
      if (fileUri.startsWith("file://")) {
        
        // Check if the file actually exists on this device
        let fileInfo;
        try {
          fileInfo = await FileSystem.getInfoAsync(fileUri);
        } catch (fileCheckError) {
          // If file check fails, assume file doesn't exist
          fileInfo = { exists: false };
        }
        
        if (fileInfo.exists) {
          // File exists locally - copy to cache directory first (for proper sharing permissions)
          const tempPath = `${FileSystem.cacheDirectory}${fileName}`;
          
          try {
            // Copy file to cache directory
            await FileSystem.copyAsync({
              from: fileUri,
              to: tempPath
            });
            
            if (await Sharing.isAvailableAsync()) {
              await Sharing.shareAsync(tempPath, {
                dialogTitle: `Download ${fileName}`,
                mimeType: "*/*"
              });
              
              // Clean up temp file after a delay
              setTimeout(() => {
                FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => undefined);
              }, 5000);
            } else {
              Alert.alert("Download", `File: ${fileName}\nPath: ${tempPath}`);
            }
          } catch (copyError) {
            Alert.alert("Download Failed", "Unable to access the file. Please try again.");
          }
        } else {
          // File doesn't exist locally (it's from user's device) - try to fetch from server
          // Extract filename from the file:// URI
          const uriParts = fileUri.split('/');
          const fullFileName = uriParts[uriParts.length - 1];
          // Remove timestamp prefix if present (format: TIMESTAMP_FILENAME)
          const fileNameWithoutTimestamp = fullFileName.replace(/^\d+_/, '');
          const baseFileName = fileNameWithoutTimestamp.split("_").pop() || fileName;
          
          // Construct possible server URLs
          const possibleUrls = [
            `${MAIN_BACKEND_URL}/uploads/files/${fullFileName}`,
            `${MAIN_BACKEND_URL}/uploads/files/${fileNameWithoutTimestamp}`,
            `${MAIN_BACKEND_URL}/uploads/files/${baseFileName}`,
            `${MAIN_BACKEND_URL}/uploads/project_files/${fullFileName}`,
            `${MAIN_BACKEND_URL}/uploads/project_files/${fileNameWithoutTimestamp}`,
            `${MAIN_BACKEND_URL}/uploads/project_files/${baseFileName}`,
            `${MAIN_BACKEND_URL}/uploads/${fullFileName}`,
            `${MAIN_BACKEND_URL}/uploads/${fileNameWithoutTimestamp}`
          ];
          
          // Try to fetch from server with each possible URL
          let serverFileFound = false;
          for (const serverUrl of possibleUrls) {
            try {
              const headers: HeadersInit = {};
              if (token) {
                headers['Authorization'] = `Bearer ${token}`;
              }
              
              const response = await fetch(serverUrl, { headers });
              
              if (response.ok) {
                // Found the file on server - download it
                serverFileFound = true;
                fileUri = serverUrl; // Update fileUri to server URL
                
                // Break out of file:// handling and let it fall through to remote URL handling
                break;
              }
            } catch (e) {
              continue;
            }
          }
          
          if (!serverFileFound) {
            // No server URL worked - show error
            Alert.alert("Download Failed", "This file was stored locally on the user's device but is not available on the server. Please ask the user to re-upload the file.");
            return;
          }
        }
      }
      
      // Handle remote URL (either original or server URL found above)
      if (!fileUri.startsWith("file://")) {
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
        
        // Verify file was written successfully before sharing
        const fileInfo = await FileSystem.getInfoAsync(downloadPath);
        
        if (!fileInfo.exists) {
          throw new Error("File was not written successfully");
        }
        
        // Share the downloaded file
        if (await Sharing.isAvailableAsync()) {
          // FileSystem.cacheDirectory already returns a file:// URI, so use downloadPath directly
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

  const handleUploadFile = async () => {
    if (!fileName.trim() || !fileUri || !fileProjectId || !fileUserId) {
      Alert.alert("Missing info", "Please fill all file fields including selecting a file and user.");
      return;
    }
    
    // Security: Validate file type
    if (!validateFileType(fileName, ALLOWED_FILE_EXTENSIONS)) {
      Alert.alert(
        "Invalid File Type",
        `Only the following file types are allowed: ${ALLOWED_FILE_EXTENSIONS.join(', ')}`,
        [{ text: "OK" }]
      );
      return;
    }
    
    // Security: Check file size before upload
    try {
      const fileInfo = await FileSystem.getInfoAsync(fileUri);
      if (fileInfo.exists && fileInfo.size !== undefined) {
        const maxSize = isImageFile(fileName) ? MAX_IMAGE_SIZE : MAX_DOCUMENT_SIZE;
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
    
    const selectedProjectForFile = allProjectsForAdmin.find((p) => p.id === fileProjectId);
    
    try {
      // Read file as base64
      let fileBase64: string | undefined;
      try {
        fileBase64 = await FileSystem.readAsStringAsync(fileUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
      } catch (readError) {
        if (__DEV__) {
          console.warn("Failed to read file as base64:", readError);
        }
      }
      
      // Upload to backend API
      const uploadResponse = await api.uploadFile(token, fileProjectId, {
        fileName: fileName,
        fileData: fileBase64,
        fileUri: fileUri
      });
      
      // Get the server URL from response (or construct it if needed)
      let serverFileUrl = uploadResponse.data?.url || fileUri;
      
      // If URL is relative (starts with /uploads/), prepend backend URL
      if (serverFileUrl.startsWith("/uploads/")) {
        serverFileUrl = `${MAIN_BACKEND_URL}${serverFileUrl}`;
      }
      
      // Ensure userId is a string for consistency
      const targetFileUserId = fileUserId ? String(fileUserId) : undefined;
      if (__DEV__) {
        console.log("[AdminScreen] Creating file history entry:", {
          action: "File Uploaded by Admin",
          userId: targetFileUserId,
          fileUserId: fileUserId,
          fileUserIdType: typeof fileUserId,
          projectId: fileProjectId
        });
      }
      // Add to project history so it shows in user's Projects page
      const historyEntry: ProjectHistoryItem = {
        id: `admin-file-${Date.now()}`,
        action: "File Uploaded by Admin",
        input: {
          fileName: fileName,
          fileUri: serverFileUrl, // Use server URL, not local URI
          project: selectedProjectForFile?.name || ""
        },
        output: {},
        timestamp: new Date().toISOString(),
        summary: `Admin uploaded file: ${fileName}`,
        userId: targetFileUserId, // Target user's ID (as string)
        projectId: fileProjectId
      };
      await appendProjectHistory(historyEntry);
      
      // Find the target user to get their email for push notifications
      const targetUser = allUsers.find(u => String(u.id) === String(fileUserId) || u.id === fileUserId);
      const targetUserEmail = targetUser?.email;
      
      // Create notification (no source field so it shows in profile notifications)
      const notification = {
        id: `file-upload-${Date.now()}`,
        type: "Project" as const,
        title: "New File Available",
        description: `${fileName} has been uploaded`,
        timestamp: new Date().toISOString(),
        read: false,
        projectId: fileProjectId,
        userId: fileUserId,
        userEmail: targetUserEmail // Add userEmail for push notification lookup
        // No source field - this makes it show in profileNotifications
      };
      await pushNotification(notification);
      
      Alert.alert("File uploaded", "File has been uploaded to the project.");
      
      setFileName("");
      setFileUri(null);
      setFileProjectId("");
      setFileUserId("");
    } catch (error) {
      if (__DEV__) {
        console.error("Failed to upload file:", error);
      }
      Alert.alert("Error", "Failed to upload file. Please try again.");
    }
  };

  // Sort admin notifications by timestamp (newest first) and filter unread
  const sortedAdminNotifications = useMemo(() => {
    return [...adminNotifications]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10); // Show latest 10
  }, [adminNotifications]);

  const unreadAdminCount = useMemo(() => {
    return adminNotifications.filter((n) => !n.read).length;
  }, [adminNotifications]);

  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background
    },
    content: {
      padding: spacing.lg,
      paddingBottom: spacing.lg + 100
    },
    header: {
      marginBottom: spacing.lg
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
    tabRowContainer: {
      marginTop: spacing.lg,
      marginBottom: spacing.lg,
      borderWidth: 0,
      borderTopWidth: 0,
      borderBottomWidth: 0
    },
    tabRow: {
      flexDirection: "row",
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#E7F8FF",
      borderRadius: radius.md,
      padding: spacing.xs,
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: colors.electricBlue
    },
    tabButton: {
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.md,
      minWidth: 80,
      backgroundColor: "transparent",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 3,
      elevation: 2
    },
    tabButtonActive: {
      backgroundColor: colors.electricGreen,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    tabLabel: {
      color: colors.textSecondary,
      fontWeight: "600"
    },
    tabLabelActive: {
      color: "#000000",
      fontWeight: "600"
    },
    sectionCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border
    },
    label: {
      marginTop: spacing.md,
      marginBottom: spacing.xs,
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: "600"
    },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      backgroundColor: colors.surface,
      color: colors.textPrimary
    },
    textArea: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      backgroundColor: colors.surface,
      color: colors.textPrimary,
      minHeight: 100,
      textAlignVertical: "top"
    },
    primaryButton: {
      marginTop: spacing.lg,
      backgroundColor: colors.electricBlue,
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      alignItems: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    primaryButtonInRow: {
      marginTop: 0,
      flex: 1
    },
    primaryButtonLabel: {
      color: isDark ? "#000000" : colors.textPrimary,
      fontWeight: "700"
    },
    replyButtonRow: {
      flexDirection: "row",
      marginTop: spacing.lg,
      justifyContent: "space-between"
    },
    replyButton: {
      flex: 1,
      marginTop: 0,
      marginRight: spacing.sm
    },
    closeTicketButton: {
      flex: 1,
      backgroundColor: colors.surface,
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.border,
      marginTop: 0,
      marginLeft: spacing.sm,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    closeTicketButtonLabel: {
      color: colors.textPrimary,
      fontWeight: "600",
      fontSize: 14,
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
    secondaryButton: {
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      alignItems: "center",
      borderWidth: 1,
      flex: 1,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    secondaryButtonLabel: {
      color: colors.textPrimary,
      fontWeight: "700"
    },
    emptyText: {
      textAlign: "center",
      color: colors.textSecondary,
      marginTop: spacing.lg
    },
    ticketCard: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      marginBottom: spacing.md
    },
    ticketCardActive: {
      borderColor: colors.electricBlue,
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF"
    },
    ticketHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: spacing.xs
    },
    ticketSubject: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
      flex: 1
    },
    ticketBadge: {
      backgroundColor: `${colors.electricBlue}20`,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.sm
    },
    ticketBadgeLabel: {
      fontSize: 12,
      color: colors.textPrimary,
      fontWeight: "700"
    },
    ticketMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    ticketMessage: {
      color: colors.textPrimary,
      marginTop: spacing.sm
    },
    replyCount: {
      fontSize: 12,
      color: colors.electricBlue,
      marginTop: spacing.xs,
      fontWeight: "600"
    },
    ticketDetailCard: {
      marginTop: spacing.lg,
      borderWidth: 1,
      borderColor: colors.electricBlue,
      borderRadius: radius.md,
      padding: spacing.lg,
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF"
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
      marginBottom: spacing.lg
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
      backgroundColor: colors.surface,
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
    replyTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.md
    },
    projectSelector: {
      marginBottom: spacing.md
    },
    projectChip: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      marginRight: spacing.sm
    },
    projectChipActive: {
      borderColor: colors.electricBlue,
      backgroundColor: `${colors.electricBlue}20`
    },
    projectChipText: {
      color: colors.textPrimary,
      fontWeight: "600"
    },
    serviceBoxesContainer: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.md,
      marginTop: spacing.md
    },
    serviceBox: {
      flex: 1,
      minWidth: "30%",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.lg,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 100
    },
    serviceBoxSelected: {
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF",
      borderColor: colors.electricBlue,
      borderWidth: 2
    },
    serviceBoxTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
      textAlign: "center"
    },
    serviceBoxTitleSelected: {
      color: "#000000"
    },
    emailInputContainer: {
      marginTop: spacing.lg,
      padding: spacing.md,
      backgroundColor: colors.background,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border
    },
    emailInputButtons: {
      flexDirection: "row",
      gap: spacing.md,
      marginTop: spacing.md
    },
    emailInputButton: {
      flex: 1,
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center"
    },
    cancelButton: {
      backgroundColor: colors.electricGreen,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    assignButton: {
      backgroundColor: colors.electricBlue,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    emailInputButtonText: {
      fontSize: 16,
      fontWeight: "600",
      color: "#000000"
    },
    buttonDisabled: {
      opacity: 0.5
    },
    clientUploadCard: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      marginBottom: spacing.md,
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF"
    },
    clientUploadTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    userInfoBadge: {
      backgroundColor: colors.electricBlue,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radius.sm,
      marginBottom: spacing.xs,
      alignSelf: "flex-start"
    },
    userInfoText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textPrimary
    },
    clientUploadMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    linkButton: {
      marginTop: spacing.sm,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      backgroundColor: colors.electricBlue,
      borderRadius: radius.md,
      alignSelf: "flex-start",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    linkButtonText: {
      color: colors.textPrimary,
      fontWeight: "600"
    },
    notificationCard: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      marginBottom: spacing.sm,
      backgroundColor: colors.surface
    },
    notificationCardUnread: {
      borderColor: colors.electricBlue,
      backgroundColor: `${colors.electricBlue}10`
    },
    notificationHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: spacing.xs
    },
    notificationTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
      flex: 1
    },
    notificationDescription: {
      fontSize: 12,
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    notificationTime: {
      fontSize: 11,
      color: colors.textSecondary
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.electricBlue,
      marginLeft: spacing.xs
    },
    selectFileButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      backgroundColor: colors.background,
      marginBottom: spacing.md,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.25,
      shadowRadius: 5,
      elevation: 4
    },
    selectFileButtonText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary
    },
    assignmentSelector: {
      marginTop: spacing.sm,
      marginBottom: spacing.md,
      maxHeight: 120
    },
    assignmentSelectorContent: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: spacing.xs
    },
    assignmentChip: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      marginRight: spacing.sm,
      minWidth: 150,
      alignItems: "center"
    },
    assignmentChipActive: {
      borderColor: colors.electricBlue,
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF"
    },
    assignmentChipText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    assignmentChipEmail: {
      fontSize: 11,
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    assignmentChipProgress: {
      fontSize: 12,
      fontWeight: "600",
      color: "#00ED00"
    },
    progressAdjustmentContainer: {
      marginTop: spacing.lg,
      padding: spacing.md,
      backgroundColor: colors.background,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border
    },
    progressSliderContainer: {
      marginTop: spacing.md
    },
    progressLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.md,
      textAlign: "center"
    },
    sliderTrack: {
      height: 8,
      backgroundColor: colors.border,
      borderRadius: radius.sm,
      position: "relative",
      marginBottom: spacing.md
    },
    sliderFill: {
      height: "100%",
      backgroundColor: colors.electricBlue,
      borderRadius: radius.sm
    },
    sliderThumb: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.electricBlue,
      position: "absolute",
      top: -6,
      marginLeft: -10,
      borderWidth: 2,
      borderColor: colors.surface
    },
    sliderControls: {
      flexDirection: "row",
      gap: spacing.md,
      marginBottom: spacing.md,
      justifyContent: "center"
    },
    sliderButton: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    sliderButtonText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary
    },
    presetButtons: {
      flexDirection: "row",
      gap: spacing.sm,
      marginBottom: spacing.md,
      flexWrap: "wrap",
      justifyContent: "center"
    },
    presetButton: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      minWidth: 50,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    presetButtonText: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textPrimary,
      textAlign: "center"
    },
    usersTableScrollContainer: {
      marginTop: spacing.md
    },
    usersTableContainer: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      overflow: "hidden",
      minWidth: 600
    },
    usersTableHeader: {
      flexDirection: "row",
      backgroundColor: colors.electricBlue,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border
    },
    usersTableHeaderText: {
      fontSize: 12,
      fontWeight: "700",
      color: colors.textPrimary,
      textTransform: "uppercase",
      letterSpacing: 0.5
    },
    usersTableRow: {
      flexDirection: "row",
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
      position: "relative"
    },
    usersTableRowEven: {
      backgroundColor: colors.background
    },
    usersTableRowSelected: {
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF",
      borderLeftWidth: 4,
      borderLeftColor: colors.electricBlue
    },
    usersTableSelectedIndicator: {
      position: "absolute",
      right: spacing.md,
      top: spacing.md,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.electricBlue,
      justifyContent: "center",
      alignItems: "center"
    },
    usersTableSelectedText: {
      color: colors.textPrimary,
      fontSize: 14,
      fontWeight: "700"
    },
    usersTableCell: {
      fontSize: 14,
      color: colors.textPrimary,
      paddingRight: spacing.md
    },
    usersTableColName: {
      width: 180,
      minWidth: 180
    },
    usersTableColEmail: {
      width: 220,
      minWidth: 220
    },
    usersTableColCompany: {
      width: 150,
      minWidth: 150
    },
    usersTableColRole: {
      width: 120,
      minWidth: 120
    },
    usersTableColActions: {
      width: 80,
      minWidth: 80,
      paddingRight: 0,
      justifyContent: "center",
      alignItems: "flex-start"
    },
    usersTableRowContent: {
      flexDirection: "row",
      flex: 1,
      alignItems: "center"
    },
    deleteUserButton: {
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      backgroundColor: isDark ? "#8B0000" : "#FF3B30",
      minWidth: 40,
      alignItems: "center",
      justifyContent: "center"
    },
    deleteUserButtonText: {
      fontSize: 16,
      color: "#FFFFFF"
    },
    usersSelectedCard: {
      marginTop: spacing.lg,
      padding: spacing.md,
      backgroundColor: colors.electricBlue,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.electricBlue
    },
    usersSelectedTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    usersSelectedText: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    usersSelectedSubtext: {
      fontSize: 12,
      color: colors.textPrimary,
      opacity: 0.9
    },
    usersInfoCard: {
      marginTop: spacing.lg,
      padding: spacing.md,
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF",
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.electricBlue
    },
    usersInfoTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.sm
    },
    usersInfoText: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 20,
      marginBottom: spacing.xs
    },
    requestCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: spacing.md,
      marginBottom: spacing.md,
      borderWidth: 1,
      borderColor: colors.border
    },
    requestCardActive: {
      borderColor: colors.electricBlue,
      borderWidth: 2
    },
    requestHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginBottom: spacing.sm
    },
    requestServiceType: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.electricBlue,
      marginBottom: spacing.xs
    },
    requestProjectName: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary
    },
    requestBadge: {
      backgroundColor: `${colors.electricBlue}20`,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs * 0.5,
      borderRadius: radius.sm
    },
    requestBadgeLabel: {
      fontSize: 11,
      fontWeight: "600",
      color: colors.electricBlue
    },
    requestMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    requestDescription: {
      fontSize: 14,
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    requestTime: {
      fontSize: 11,
      color: colors.textSecondary
    },
    requestDetailCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: spacing.lg,
      marginTop: spacing.md,
      borderWidth: 1,
      borderColor: colors.border
    },
    requestDetailHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: spacing.lg
    },
    requestDetailTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
      flex: 1
    },
    requestDetailSection: {
      marginBottom: spacing.md
    },
    requestDetailLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    requestDetailValue: {
      fontSize: 14,
      color: colors.textPrimary,
      lineHeight: 20
    },
    requestActionsContainer: {
      marginTop: spacing.lg,
      paddingTop: spacing.lg,
      borderTopWidth: 1,
      borderTopColor: colors.border
    },
    requestActionSection: {
      marginBottom: spacing.md
    },
    requestButtonRow: {
      flexDirection: "row",
      gap: spacing.md,
      marginTop: spacing.md
    },
    declineButton: {
      backgroundColor: "#FF3B30",
      borderColor: "#FF3B30",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.4,
      shadowRadius: 10,
      elevation: 6
    },
    declineButtonLabel: {
      color: colors.textPrimary,
      fontWeight: "700"
    }
  }), [colors, isDark]);

  return (
    <KeyboardAvoidingView 
      style={styles.container} 
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.pageTitle}>Admin Dashboard</Text>
        <Text style={styles.pageSubtitle}>Manage clients, projects, and tickets</Text>
      </View>

      {/* Admin Notifications Section */}
      {sortedAdminNotifications.length > 0 ? (
        <View style={styles.sectionCard}>
          <SectionHeader 
            title="Recent Activity" 
            subtitle={unreadAdminCount > 0 ? `${unreadAdminCount} new submission${unreadAdminCount > 1 ? 's' : ''}` : "User submissions and updates"} 
          />
          {sortedAdminNotifications.map((notification, index) => (
            <TouchableOpacity
              key={`${notification.id}-${index}`}
              style={[
                styles.notificationCard,
                !notification.read && styles.notificationCardUnread
              ]}
              onPress={async () => {
                if (!notification.read) {
                  await markNotificationAsRead(notification.id);
                }
                // Navigate to relevant tab based on notification type
                if (notification.type === "Ticket") {
                  setActiveTab("tickets");
                  // If notification has ticketId, find and select that ticket
                  if (notification.ticketId) {
                    // Wait a bit for tab to switch, then find and select the ticket
                    setTimeout(() => {
                      const ticket = clientTickets.find((t) => t.id === notification.ticketId);
                      if (ticket) {
                        setSelectedTicket(ticket);
                      }
                    }, 100);
                  }
                } else if (notification.type === "Invoice") {
                  setActiveTab("invoices");
                } else if (notification.type === "Project") {
                  setActiveTab("files");
                }
              }}
            >
              <View style={styles.notificationHeader}>
                <Text style={styles.notificationTitle}>{notification.title}</Text>
                {!notification.read && <View style={styles.unreadDot} />}
              </View>
              <Text style={styles.notificationDescription}>{notification.description}</Text>
              <Text style={styles.notificationTime}>
                {new Date(notification.timestamp).toLocaleString()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        style={styles.tabRowContainer}
        contentContainerStyle={styles.tabRow}
      >
        {(["tickets", "projects", "requests", "invoices", "files", "users"] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabLabel, activeTab === tab && styles.tabLabelActive]}>
              {tab === "tickets" ? "Tickets" : tab === "projects" ? "Projects" : tab === "requests" ? "Requests" : tab === "invoices" ? "Invoices" : tab === "files" ? "Files" : "Users"}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {activeTab === "tickets" ? (
        <View style={styles.sectionCard}>
          <SectionHeader title="Client Tickets" subtitle="View and reply to client tickets" />
          
          {clientTickets.length === 0 ? (
            <Text style={styles.emptyText}>No client tickets yet.</Text>
          ) : (
            <>
              {clientTickets.map((ticket, index) => (
                <TouchableOpacity
                  key={`ticket-${ticket.id}-${index}`}
                  style={[
                    styles.ticketCard,
                    selectedTicket?.id === ticket.id && styles.ticketCardActive
                  ]}
                  onPress={() => setSelectedTicket(ticket)}
                >
                  <View style={styles.ticketHeader}>
                    <Text style={styles.ticketSubject}>{ticket.subject}</Text>
                    <View style={styles.ticketBadge}>
                      <Text style={styles.ticketBadgeLabel}>{ticket.status}</Text>
                    </View>
                  </View>
                  <Text style={styles.ticketMeta}>
                    From: {ticket.userName} ({ticket.userEmail})
                  </Text>
                  <Text style={styles.ticketMeta}>
                    {ticket.projectName ? `Project: ${ticket.projectName}` : "General inquiry"}
                  </Text>
                  <Text style={styles.ticketMessage}>{ticket.message}</Text>
                  {ticket.replies && ticket.replies.length > 0 && (
                    <Text style={styles.replyCount}>{ticket.replies.length} reply(ies)</Text>
                  )}
                </TouchableOpacity>
              ))}
            </>
          )}

          {selectedTicket ? (
            <View style={styles.ticketDetailCard}>
              <View style={styles.ticketDetailHeader}>
                <Text style={styles.ticketDetailTitle}>{selectedTicket.subject}</Text>
                <TouchableOpacity onPress={() => setSelectedTicket(null)}>
                  <Text style={styles.closeButton}>✕</Text>
                </TouchableOpacity>
              </View>
              
              <View style={styles.ticketDetailBadge}>
                <Text style={styles.ticketDetailBadgeLabel}>{selectedTicket.status}</Text>
              </View>
              
              <View style={styles.ticketDetailSection}>
                <Text style={styles.ticketDetailLabel}>From: {selectedTicket.userName} ({selectedTicket.userEmail})</Text>
                <Text style={styles.ticketDetailMeta}>
                  {selectedTicket.projectName ? `Project: ${selectedTicket.projectName}` : "General inquiry"}
                </Text>
              </View>
              
              <View style={styles.ticketDetailSection}>
                <Text style={styles.ticketDetailLabel}>Client Message:</Text>
                <Text style={styles.ticketDetailText}>{selectedTicket.message}</Text>
                <Text style={styles.ticketDetailMeta}>
                  Created: {new Date(selectedTicket.createdAt || selectedTicket.updatedAt).toLocaleString()}
                </Text>
              </View>

              {selectedTicket.replies && selectedTicket.replies.length > 0 ? (
                <View style={styles.ticketDetailSection}>
                  <Text style={styles.ticketDetailLabel}>Replies ({selectedTicket.replies.length}):</Text>
                  {selectedTicket.replies
                    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
                    .map((reply, replyIndex) => (
                      <View key={`reply-${reply.id}-${replyIndex}`} style={styles.replyCard}>
                        <Text style={styles.replyHeader}>
                          {reply.senderRole === "admin" ? "Admin" : reply.senderName} • {new Date(reply.timestamp).toLocaleString()}
                        </Text>
                        <Text style={styles.replyMessage}>{reply.message}</Text>
                      </View>
                    ))}
                </View>
              ) : null}

              {selectedTicket.status !== "Resolved" ? (
                <View style={styles.ticketDetailSection}>
                  <Text style={styles.replyTitle}>Reply to Ticket</Text>
                  <TextInput
                    style={styles.textArea}
                    placeholder="Enter your reply..."
                    placeholderTextColor={colors.textSecondary}
                    value={replyMessage}
                    onChangeText={setReplyMessage}
                    multiline
                    numberOfLines={4}
                  />
                  <View style={styles.replyButtonRow}>
                    <TouchableOpacity 
                      style={[styles.primaryButton, styles.replyButton]} 
                      onPress={handleReplyToTicket}
                      disabled={!replyMessage.trim()}
                    >
                      <Text style={styles.primaryButtonLabel}>Send Reply</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                      style={styles.closeTicketButton}
                      onPress={() => handleCloseTicket(selectedTicket)}
                    >
                      <Text style={styles.closeTicketButtonLabel}>Close Ticket</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.ticketDetailSection}>
                  <Text style={styles.resolvedText}>✓ This ticket has been resolved</Text>
                </View>
              )}
            </View>
          ) : null}
        </View>
      ) : null}

      {activeTab === "projects" ? (
        <>
          <View style={styles.sectionCard}>
            <SectionHeader title="Assign Services to Clients" subtitle="Select a service to assign to a client" />
            
            <View style={styles.serviceBoxesContainer}>
              <TouchableOpacity
                style={[
                  styles.serviceBox,
                  pendingServiceType === "Web App" && styles.serviceBoxSelected
                ]}
                onPress={() => handleAssignService("Web App")}
              >
                <Text style={[
                  styles.serviceBoxTitle,
                  pendingServiceType === "Web App" && styles.serviceBoxTitleSelected
                ]}>
                  Web App
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.serviceBox,
                  pendingServiceType === "Mobile App" && styles.serviceBoxSelected
                ]}
                onPress={() => handleAssignService("Mobile App")}
              >
                <Text style={[
                  styles.serviceBoxTitle,
                  pendingServiceType === "Mobile App" && styles.serviceBoxTitleSelected
                ]}>
                  Mobile App
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.serviceBox,
                  pendingServiceType === "AI Agent" && styles.serviceBoxSelected
                ]}
                onPress={() => handleAssignService("AI Agent")}
              >
                <Text style={[
                  styles.serviceBoxTitle,
                  pendingServiceType === "AI Agent" && styles.serviceBoxTitleSelected
                ]}>
                  AI Agent
                </Text>
              </TouchableOpacity>
            </View>

            {showEmailInput && pendingServiceType ? (
              <View style={styles.emailInputContainer}>
                <Text style={styles.label}>
                  Enter email for "{pendingServiceType}":
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="user@example.com"
                  placeholderTextColor={colors.textSecondary}
                  value={emailInput}
                  onChangeText={setEmailInput}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text style={styles.label}>
                  Due Date (YYYY-MM-DD):
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="YYYY-MM-DD (e.g., 2024-12-31)"
                  placeholderTextColor={colors.textSecondary}
                  value={serviceDueDate}
                  onChangeText={setServiceDueDate}
                  keyboardType="default"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text style={[styles.label, { fontSize: 11, marginTop: spacing.xs, marginBottom: spacing.sm }]}>
                  Leave empty to use default (90 days from today)
                </Text>
                <View style={styles.emailInputButtons}>
                  <TouchableOpacity
                    style={[styles.emailInputButton, styles.cancelButton]}
                    onPress={handleCancelServiceAssignment}
                  >
                    <Text style={styles.emailInputButtonText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.emailInputButton, 
                      styles.assignButton,
                      isAssigning && styles.buttonDisabled
                    ]}
                    onPress={handleConfirmServiceAssignment}
                    disabled={isAssigning}
                  >
                    <Text style={styles.emailInputButtonText}>
                      {isAssigning ? "Assigning..." : "Assign"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>

          <View style={styles.sectionCard}>
            <SectionHeader title="Manage Assigned Services Progress" subtitle="Adjust progress for assigned services" />
            
            {serviceAssignments.length === 0 ? (
              <Text style={styles.emptyText}>No services assigned yet.</Text>
            ) : (
              <>
                <Text style={styles.label}>Select Service Assignment ({serviceAssignments.length} total):</Text>
                <ScrollView 
                  horizontal 
                  showsHorizontalScrollIndicator={true}
                  style={styles.assignmentSelector}
                  contentContainerStyle={styles.assignmentSelectorContent}
                >
                  {serviceAssignments.map((assignment, index) => (
                    <TouchableOpacity
                      key={`${assignment.projectId}-${assignment.email}-${index}`}
                      style={[
                        styles.assignmentChip,
                        selectedAssignmentId === assignment.projectId && styles.assignmentChipActive
                      ]}
                      onPress={() => handleSelectAssignment(assignment)}
                    >
                      <Text style={styles.assignmentChipText} numberOfLines={1}>
                        {assignment.serviceType}
                      </Text>
                      <Text style={styles.assignmentChipEmail} numberOfLines={1}>
                        {assignment.email}
                      </Text>
                      <Text style={styles.assignmentChipProgress}>
                        {assignment.progress || 0}%
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {selectedAssignmentId ? (
                  <View style={styles.progressAdjustmentContainer}>
                    <Text style={styles.label}>
                      Current Progress: <Text style={{ color: "#00ED00" }}>{serviceAssignments.find((a) => a.projectId === selectedAssignmentId)?.progress || 0}%</Text>
                    </Text>
                    
                    <View style={styles.progressSliderContainer}>
                      <Text style={styles.progressLabel}>Adjust Progress: <Text style={{ color: "#00ED00" }}>{progressValue}%</Text></Text>
                      
                      {/* Custom slider with 5% increments */}
                      <View
                        ref={sliderTrackRef}
                        style={styles.sliderTrack}
                        onLayout={(event) => {
                          const { width } = event.nativeEvent.layout;
                          setSliderWidth(width);
                        }}
                        {...panResponder.panHandlers}
                      >
                        <View 
                          style={[
                            styles.sliderFill, 
                            { width: `${progressValue}%` }
                          ]} 
                        />
                        <View
                          style={[
                            styles.sliderThumb,
                            { left: `${progressValue}%` }
                          ]}
                        />
                      </View>
                      
                      {/* Slider control buttons */}
                      <View style={styles.sliderControls}>
                        <TouchableOpacity
                          style={styles.sliderButton}
                          onPress={() => handleProgressChange(progressValue - 5)}
                          disabled={progressValue <= 0}
                        >
                          <Text style={styles.sliderButtonText}>-5%</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.sliderButton}
                          onPress={() => handleProgressChange(progressValue + 5)}
                          disabled={progressValue >= 100}
                        >
                          <Text style={styles.sliderButtonText}>+5%</Text>
                        </TouchableOpacity>
                      </View>
                      
                      {/* Quick preset buttons */}
                      <View style={styles.presetButtons}>
                        <TouchableOpacity
                          style={styles.presetButton}
                          onPress={() => handleProgressChange(0)}
                        >
                          <Text style={styles.presetButtonText}>0%</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.presetButton}
                          onPress={() => handleProgressChange(25)}
                        >
                          <Text style={styles.presetButtonText}>25%</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.presetButton}
                          onPress={() => handleProgressChange(50)}
                        >
                          <Text style={styles.presetButtonText}>50%</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.presetButton}
                          onPress={() => handleProgressChange(75)}
                        >
                          <Text style={styles.presetButtonText}>75%</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.presetButton}
                          onPress={() => handleProgressChange(100)}
                        >
                          <Text style={styles.presetButtonText}>100%</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    
                    <TouchableOpacity 
                      style={styles.primaryButton} 
                      onPress={handleUpdateServiceProgress}
                    >
                      <Text style={styles.primaryButtonLabel}>Update Progress</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </>
            )}
          </View>

          <View style={styles.sectionCard}>
            <SectionHeader title="Update Project Progress" subtitle="Update project progress and notify clients" />
            
            <Text style={styles.label}>Select Project</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.projectSelector}>
              {projects.map((project, index) => (
                <TouchableOpacity
                  key={`project-${project.id}-${index}`}
                  style={[
                    styles.projectChip,
                    selectedProjectId === project.id && styles.projectChipActive
                  ]}
                  onPress={() => setSelectedProjectId(project.id)}
                >
                  <Text style={styles.projectChipText}>{project.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {selectedProject ? (
              <>
                <Text style={styles.label}>Current Progress: {selectedProject.progress}%</Text>
                <Text style={styles.label}>New Progress (%)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0-100"
                  placeholderTextColor={colors.textSecondary}
                  value={newProgress}
                  onChangeText={setNewProgress}
                  keyboardType="numeric"
                />
                
                <Text style={styles.label}>Progress Update Message</Text>
                <TextInput
                  style={styles.textArea}
                  placeholder="Describe the progress update..."
                  placeholderTextColor={colors.textSecondary}
                  value={progressUpdate}
                  onChangeText={setProgressUpdate}
                  multiline
                  numberOfLines={4}
                />
                
                <TouchableOpacity style={styles.primaryButton} onPress={handleUpdateProgress}>
                  <Text style={styles.primaryButtonLabel}>Update Progress</Text>
                </TouchableOpacity>
              </>
            ) : (
              <Text style={styles.emptyText}>Select a project to update progress</Text>
            )}
          </View>
        </>
      ) : null}

      {activeTab === "requests" ? (
        <>
          <View style={styles.sectionCard}>
            <SectionHeader 
              title="Project Requests" 
              subtitle={`${projectRequests.length} pending request${projectRequests.length !== 1 ? 's' : ''} from users`} 
            />
            
            {projectRequests.length === 0 ? (
              <Text style={styles.emptyText}>No pending project requests.</Text>
            ) : (
              <>
                {projectRequests.map((request, index) => (
                  <TouchableOpacity
                    key={`request-${request.id}-${index}`}
                    style={[
                      styles.requestCard,
                      selectedRequest?.id === request.id && styles.requestCardActive
                    ]}
                    onPress={() => {
                      setSelectedRequest(request);
                      setRequestDueDate("");
                    }}
                  >
                    <View style={styles.requestHeader}>
                      <View>
                        <Text style={styles.requestServiceType}>{request.serviceType}</Text>
                        <Text style={styles.requestProjectName}>{request.projectName}</Text>
                      </View>
                      <View style={styles.requestBadge}>
                        <Text style={styles.requestBadgeLabel}>Pending</Text>
                      </View>
                    </View>
                    <Text style={styles.requestMeta}>
                      From: {request.contactName} ({request.contactEmail})
                    </Text>
                    <Text style={styles.requestDescription} numberOfLines={2}>
                      {request.projectDescription}
                    </Text>
                    <Text style={styles.requestTime}>
                      Submitted: {new Date(request.submittedAt).toLocaleString()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </>
            )}

            {selectedRequest ? (
              <View style={styles.requestDetailCard}>
                <View style={styles.requestDetailHeader}>
                  <Text style={styles.requestDetailTitle}>{selectedRequest.projectName}</Text>
                  <TouchableOpacity onPress={() => setSelectedRequest(null)}>
                    <Text style={styles.closeButton}>✕</Text>
                  </TouchableOpacity>
                </View>
                
                <View style={styles.requestDetailSection}>
                  <Text style={styles.requestDetailLabel}>Service Type</Text>
                  <Text style={styles.requestDetailValue}>{selectedRequest.serviceType}</Text>
                </View>

                <View style={styles.requestDetailSection}>
                  <Text style={styles.requestDetailLabel}>Project Description</Text>
                  <Text style={styles.requestDetailValue}>{selectedRequest.projectDescription}</Text>
                </View>

                {selectedRequest.projectGoals ? (
                  <View style={styles.requestDetailSection}>
                    <Text style={styles.requestDetailLabel}>Project Goals</Text>
                    <Text style={styles.requestDetailValue}>{selectedRequest.projectGoals}</Text>
                  </View>
                ) : null}

                {selectedRequest.targetAudience ? (
                  <View style={styles.requestDetailSection}>
                    <Text style={styles.requestDetailLabel}>Target Audience</Text>
                    <Text style={styles.requestDetailValue}>{selectedRequest.targetAudience}</Text>
                  </View>
                ) : null}

                {selectedRequest.budgetRange ? (
                  <View style={styles.requestDetailSection}>
                    <Text style={styles.requestDetailLabel}>Budget Range</Text>
                    <Text style={styles.requestDetailValue}>{selectedRequest.budgetRange}</Text>
                  </View>
                ) : null}

                {selectedRequest.timeline ? (
                  <View style={styles.requestDetailSection}>
                    <Text style={styles.requestDetailLabel}>Preferred Timeline</Text>
                    <Text style={styles.requestDetailValue}>{selectedRequest.timeline}</Text>
                  </View>
                ) : null}

                <View style={styles.requestDetailSection}>
                  <Text style={styles.requestDetailLabel}>Contact Information</Text>
                  <Text style={styles.requestDetailValue}>
                    Name: {selectedRequest.contactName}{"\n"}
                    Email: {selectedRequest.contactEmail}{"\n"}
                    {selectedRequest.contactPhone ? `Phone: ${selectedRequest.contactPhone}\n` : ""}
                    {selectedRequest.company ? `Company: ${selectedRequest.company}` : ""}
                  </Text>
                </View>

                {selectedRequest.additionalNotes ? (
                  <View style={styles.requestDetailSection}>
                    <Text style={styles.requestDetailLabel}>Additional Notes</Text>
                    <Text style={styles.requestDetailValue}>{selectedRequest.additionalNotes}</Text>
                  </View>
                ) : null}

                <View style={styles.requestActionsContainer}>
                  <View style={styles.requestActionSection}>
                    <Text style={styles.label}>Due Date (for confirmed projects)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={colors.textSecondary}
                      value={requestDueDate}
                      onChangeText={setRequestDueDate}
                    />
                  </View>

                  <View style={styles.requestButtonRow}>
                    <TouchableOpacity
                      style={[styles.secondaryButton, styles.declineButton]}
                      onPress={() => handleDeclineProjectRequest(selectedRequest)}
                    >
                      <Text style={styles.declineButtonLabel}>Decline</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryButton, styles.primaryButtonInRow, !requestDueDate.trim() && styles.buttonDisabled]}
                      onPress={() => handleConfirmProjectRequest(selectedRequest)}
                      disabled={!requestDueDate.trim()}
                    >
                      <Text style={styles.primaryButtonLabel}>Confirm</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : null}
          </View>

          {/* Agent Requests Section */}
          <View style={styles.sectionCard}>
            <SectionHeader 
              title="Agent Requests" 
              subtitle={`${agentRequests.length} pending agent request${agentRequests.length !== 1 ? 's' : ''} from users`} 
            />
            
            {agentRequests.length === 0 ? (
              <Text style={styles.emptyText}>No pending agent requests.</Text>
            ) : (
              <>
                {agentRequests.map((request, index) => (
                  <TouchableOpacity
                    key={`agent-request-${request.id}-${index}`}
                    style={[
                      styles.requestCard,
                      selectedAgentRequest?.id === request.id && styles.requestCardActive
                    ]}
                    onPress={() => {
                      setSelectedAgentRequest(request);
                    }}
                  >
                    <View style={styles.requestHeader}>
                      <View>
                        <Text style={styles.requestServiceType}>Agent Request</Text>
                        <Text style={styles.requestProjectName} numberOfLines={1}>
                          {request.summary.substring(0, 40)}{request.summary.length > 40 ? "..." : ""}
                        </Text>
                      </View>
                      <View style={styles.requestBadge}>
                        <Text style={styles.requestBadgeLabel}>Pending</Text>
                      </View>
                    </View>
                    <Text style={styles.requestMeta}>
                      From: {request.contactEmail}
                    </Text>
                    <Text style={styles.requestTime}>
                      Submitted: {new Date(request.submittedAt).toLocaleString()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </>
            )}

            {selectedAgentRequest ? (
              <View style={styles.requestDetailCard}>
                <View style={styles.requestDetailHeader}>
                  <Text style={styles.requestDetailTitle}>Agent Request</Text>
                  <TouchableOpacity onPress={() => setSelectedAgentRequest(null)}>
                    <Text style={styles.closeButton}>✕</Text>
                  </TouchableOpacity>
                </View>
                
                <View style={styles.requestDetailSection}>
                  <Text style={styles.requestDetailLabel}>Summary</Text>
                  <Text style={styles.requestDetailValue}>{selectedAgentRequest.summary}</Text>
                </View>

                {selectedAgentRequest.idealOutcome ? (
                  <View style={styles.requestDetailSection}>
                    <Text style={styles.requestDetailLabel}>Ideal Outcome</Text>
                    <Text style={styles.requestDetailValue}>{selectedAgentRequest.idealOutcome}</Text>
                  </View>
                ) : null}

                <View style={styles.requestDetailSection}>
                  <Text style={styles.requestDetailLabel}>Contact Email</Text>
                  <Text style={styles.requestDetailValue}>{selectedAgentRequest.contactEmail}</Text>
                </View>

                <View style={styles.requestDetailSection}>
                  <Text style={styles.requestDetailLabel}>Submitted</Text>
                  <Text style={styles.requestDetailValue}>
                    {new Date(selectedAgentRequest.submittedAt).toLocaleString()}
                  </Text>
                </View>

                <View style={styles.requestActionsContainer}>
                  <TouchableOpacity
                    style={styles.primaryButton}
                    onPress={() => {
                      const emailUrl = `mailto:${selectedAgentRequest.contactEmail}?subject=Re: Your InfiNet Agent Request`;
                      Linking.openURL(emailUrl).catch(() => {
                        Alert.alert("Error", "Unable to open email client. Please contact the user manually.");
                      });
                    }}
                  >
                    <Text style={styles.primaryButtonLabel}>Reply via Email</Text>
                  </TouchableOpacity>
                  
                  <TouchableOpacity
                    style={[styles.secondaryButton, { marginTop: spacing.md, backgroundColor: colors.electricGreen }]}
                    onPress={async () => {
                      try {
                        // Update on server first
                        const serverResponse = await api.updateAgentRequest(
                          selectedAgentRequest.id,
                          { status: "replied" },
                          token ?? null
                        );
                        
                        // Update local storage
                        const allRequests = await getItem<AgentRequest[]>(StorageKeys.AGENT_REQUESTS) ?? [];
                        const updatedRequests = allRequests.map((r) => 
                          r.id === selectedAgentRequest.id ? { ...r, status: "replied" as const } : r
                        );
                        await saveItem(StorageKeys.AGENT_REQUESTS, updatedRequests);
                        
                        // Create notification for the user
                        pushNotification({
                          id: `agent-replied-${selectedAgentRequest.id}`,
                          type: "Automation",
                          title: "Agent Request Replied",
                          description: `We've replied to your agent request via email. Please check ${selectedAgentRequest.contactEmail} for our response.`,
                          timestamp: new Date().toISOString(),
                          userId: selectedAgentRequest.userId,
                          userEmail: selectedAgentRequest.contactEmail
                        }).catch(() => undefined);
                        
                        await loadAgentRequests();
                        setSelectedAgentRequest(null);
                        Alert.alert("Marked as Replied", "The agent request has been marked as replied and the user has been notified.");
                      } catch (error) {
                        if (__DEV__) {
                          console.error("Failed to update agent request:", error);
                        }
                        Alert.alert("Error", "Failed to update request status.");
                      }
                    }}
                  >
                    <Text style={styles.secondaryButtonLabel}>Mark as Replied</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      {activeTab === "invoices" ? (
        <>
          <View style={styles.sectionCard}>
            <SectionHeader title="Client Uploaded Invoices/Receipts" subtitle="Invoices and receipts uploaded by clients" />
            
            {clientUploadedInvoices.length === 0 ? (
              <Text style={styles.emptyText}>No invoices/receipts uploaded by clients yet.</Text>
            ) : (
              clientUploadedInvoices.map((invoice, index) => (
                <View key={`invoice-${invoice.id}-${index}`} style={styles.clientUploadCard}>
                  <Text style={styles.clientUploadTitle}>{invoice.title}</Text>
                  <View style={styles.userInfoBadge}>
                    <Text style={styles.userInfoText}>Uploaded by: {invoice.userEmail}</Text>
                  </View>
                  <Text style={styles.clientUploadMeta}>
                    Amount: ${invoice.amount} • Project: {invoice.projectName}
                  </Text>
                  <Text style={styles.clientUploadMeta}>
                    Uploaded: {new Date(invoice.uploadedAt).toLocaleString()}
                  </Text>
                  <TouchableOpacity
                    style={styles.linkButton}
                    onPress={() => handleDownloadFile(invoice.url, invoice.title)}
                  >
                    <Text style={styles.linkButtonText}>Download Invoice/Receipt</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          <View style={styles.sectionCard}>
            <SectionHeader title="Upload Invoice to Clients" subtitle="Upload invoices to client projects" />
            
            <Text style={styles.label}>Invoice Title</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Sprint 4 Delivery"
              placeholderTextColor={colors.textSecondary}
              value={invoiceTitle}
              onChangeText={setInvoiceTitle}
            />
            
            <Text style={styles.label}>Amount</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 4200"
              placeholderTextColor={colors.textSecondary}
              value={invoiceAmount}
              onChangeText={setInvoiceAmount}
              keyboardType="numeric"
            />
            
            <Text style={styles.label}>Project</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.projectSelector}>
              {allProjectsForAdmin.map((project, index) => (
                <TouchableOpacity
                  key={`admin-project-${project.id}-${index}`}
                  style={[
                    styles.projectChip,
                    invoiceProjectId === project.id && styles.projectChipActive
                  ]}
                  onPress={() => setInvoiceProjectId(project.id)}
                >
                  <Text style={styles.projectChipText}>{project.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            
            <Text style={styles.label}>Select Invoice File</Text>
            <TouchableOpacity style={styles.selectFileButton} onPress={handleSelectInvoiceFile}>
              <Text style={styles.selectFileButtonText}>
                {invoiceFileName ? invoiceFileName : "Select File"}
              </Text>
            </TouchableOpacity>
            
            <Text style={styles.label}>Select User</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.projectSelector}>
              {availableUsers.map((user, index) => (
                <TouchableOpacity
                  key={`user-${user.id}-${index}`}
                  style={[
                    styles.projectChip,
                    invoiceUserId === user.id && styles.projectChipActive
                  ]}
                  onPress={() => setInvoiceUserId(user.id)}
                >
                  <Text style={styles.projectChipText}>{user.email}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            
            <Text style={styles.label}>Due Date</Text>
            <TextInput
              style={styles.input}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textSecondary}
              value={invoiceDueDate}
              onChangeText={setInvoiceDueDate}
            />
            
            <TouchableOpacity style={styles.primaryButton} onPress={handleUploadInvoice}>
              <Text style={styles.primaryButtonLabel}>Upload Invoice</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : null}

      {activeTab === "files" ? (
        <>
          <View style={styles.sectionCard}>
            <SectionHeader title="Client Uploaded Files" subtitle="Files uploaded by clients" />
            
            {clientUploadedFiles.length === 0 ? (
              <Text style={styles.emptyText}>No files uploaded by clients yet.</Text>
            ) : (
              clientUploadedFiles.map((file, index) => (
                <View key={`file-${file.id}-${index}`} style={styles.clientUploadCard}>
                  <Text style={styles.clientUploadTitle}>{file.name}</Text>
                  <View style={styles.userInfoBadge}>
                    <Text style={styles.userInfoText}>Uploaded by: {file.userEmail}</Text>
                  </View>
                  <Text style={styles.clientUploadMeta}>
                    Project: {file.projectName}
                  </Text>
                  <Text style={styles.clientUploadMeta}>
                    Uploaded: {new Date(file.uploadedAt).toLocaleString()}
                  </Text>
                  <TouchableOpacity
                    style={styles.linkButton}
                    onPress={() => handleDownloadFile(file.url, file.name)}
                  >
                    <Text style={styles.linkButtonText}>Download File</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          <View style={styles.sectionCard}>
            <SectionHeader title="Upload File to Clients" subtitle="Upload files to client projects" />
            
            <Text style={styles.label}>Select File</Text>
            <TouchableOpacity style={styles.selectFileButton} onPress={handleSelectFile}>
              <Text style={styles.selectFileButtonText}>
                {fileName ? fileName : "Select File"}
              </Text>
            </TouchableOpacity>
            
            <Text style={styles.label}>Project</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.projectSelector}>
              {allProjectsForAdmin.map((project, index) => (
                <TouchableOpacity
                  key={`admin-project-${project.id}-${index}`}
                  style={[
                    styles.projectChip,
                    fileProjectId === project.id && styles.projectChipActive
                  ]}
                  onPress={() => setFileProjectId(project.id)}
                >
                  <Text style={styles.projectChipText}>{project.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            
            <Text style={styles.label}>Select User</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.projectSelector}>
              {availableUsers.map((user, index) => (
                <TouchableOpacity
                  key={`user-${user.id}-${index}`}
                  style={[
                    styles.projectChip,
                    fileUserId === user.id && styles.projectChipActive
                  ]}
                  onPress={() => setFileUserId(user.id)}
                >
                  <Text style={styles.projectChipText}>{user.email}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            
            <TouchableOpacity style={styles.primaryButton} onPress={handleUploadFile}>
              <Text style={styles.primaryButtonLabel}>Upload File</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : null}

      {activeTab === "users" ? (
        <View style={styles.sectionCard}>
          <SectionHeader 
            title="Registered Users" 
            subtitle={`${allUsers.length} total user${allUsers.length !== 1 ? 's' : ''} registered`} 
          />
          
          {isLoadingUsers ? (
            <Text style={styles.emptyText}>Loading users...</Text>
          ) : allUsers.length === 0 ? (
            <Text style={styles.emptyText}>No users registered yet.</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.usersTableScrollContainer}>
              <View style={styles.usersTableContainer}>
                {/* Table Header */}
                <View style={styles.usersTableHeader}>
                  <Text style={[styles.usersTableHeaderText, styles.usersTableColName]}>Name</Text>
                  <Text style={[styles.usersTableHeaderText, styles.usersTableColEmail]}>Email</Text>
                  <Text style={[styles.usersTableHeaderText, styles.usersTableColCompany]}>Company</Text>
                  <Text style={[styles.usersTableHeaderText, styles.usersTableColRole]}>Role</Text>
                  <Text style={[styles.usersTableHeaderText, styles.usersTableColActions]}>Actions</Text>
                </View>
                
                {/* Table Rows */}
                {allUsers.map((userItem, index) => (
                  <View
                    key={userItem.id}
                    style={[
                      styles.usersTableRow,
                      index % 2 === 0 && styles.usersTableRowEven,
                      selectedUserId === userItem.id && styles.usersTableRowSelected
                    ]}
                  >
                    <TouchableOpacity
                      style={styles.usersTableRowContent}
                      onPress={() => {
                        setSelectedUserId(userItem.id);
                        // Also set for invoice and file forms
                        setInvoiceUserId(userItem.id);
                        setFileUserId(userItem.id);
                      }}
                    >
                      <Text style={[styles.usersTableCell, styles.usersTableColName, { fontWeight: "600" }]}>
                        {userItem.name || "N/A"}
                      </Text>
                      <Text style={[styles.usersTableCell, styles.usersTableColEmail]}>
                        {userItem.email}
                      </Text>
                      <Text style={[styles.usersTableCell, styles.usersTableColCompany]}>
                        {userItem.company || "—"}
                      </Text>
                      <Text style={[styles.usersTableCell, styles.usersTableColRole]}>
                        {userItem.role || "Member"}
                      </Text>
                      <View style={[styles.usersTableCell, styles.usersTableColActions]}>
                        <TouchableOpacity
                          style={styles.deleteUserButton}
                          onPress={(e) => {
                            e.stopPropagation();
                            handleDeleteUser(userItem.id);
                          }}
                          disabled={isLoadingUsers || user?.id === userItem.id}
                        >
                          <Text style={styles.deleteUserButtonText}>🗑️</Text>
                        </TouchableOpacity>
                      </View>
                      {selectedUserId === userItem.id && (
                        <View style={styles.usersTableSelectedIndicator}>
                          <Text style={styles.usersTableSelectedText}>✓</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
          
          {selectedUserId ? (
            <View style={styles.usersSelectedCard}>
              <Text style={styles.usersSelectedTitle}>Selected User</Text>
              <Text style={styles.usersSelectedText}>
                {allUsers.find(u => u.id === selectedUserId)?.name || "Unknown"} ({allUsers.find(u => u.id === selectedUserId)?.email || ""})
              </Text>
              <Text style={styles.usersSelectedSubtext}>
                This user is now selected for invoices and files. Switch to Invoices or Files tab to use.
              </Text>
            </View>
          ) : null}
          
          <View style={styles.usersInfoCard}>
            <Text style={styles.usersInfoTitle}>Quick Actions</Text>
            <Text style={styles.usersInfoText}>
              Tap on any user row to select them. The selected user will be automatically set in the Invoices and Files tabs.
            </Text>
            <Text style={styles.usersInfoText}>
              You can also select users directly from the dropdowns in the Invoices and Files tabs.
            </Text>
          </View>
        </View>
      ) : null}
    </ScrollView>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
};

export default AdminScreen;
