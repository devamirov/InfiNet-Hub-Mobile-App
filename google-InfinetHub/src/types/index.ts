export type TicketReply = {
  id: string;
  ticketId: string;
  message: string;
  senderId: string;
  senderName: string;
  senderRole: "admin" | "client";
  timestamp: string;
};

export type Ticket = {
  id: string;
  subject: string;
  message: string;
  status: "Open" | "In Progress" | "Resolved";
  updatedAt: string;
  projectId?: string;
  projectName?: string;
  userId?: string;
  userName?: string;
  replies?: TicketReply[];
};

export type ProjectFile = {
  id: string;
  name: string;
  url: string;
  uploadedAt: string;
};

export type Project = {
  id: string;
  name: string;
  status: "Active" | "Planning" | "Delayed" | "Completed" | "Pending" | "Declined" | "In Progress";
  progress: number;
  dueDate: string;
  description: string;
  tickets: Ticket[];
  files: ProjectFile[];
};

export type InvoiceStatus = "Draft" | "Sent" | "Paid" | "Overdue";

export type Invoice = {
  id: string;
  projectId: string;
  title: string;
  amount: number;
  currency: string;
  issuedOn: string;
  dueOn: string;
  status: InvoiceStatus;
  paymentMethod: "Whish Money" | "Wire" | "Card";
  receiptUrl?: string;
};

export type Activity = {
  id: string;
  type: "Project" | "Invoice" | "Ticket" | "Automation" | "Tool" | "AI" | "Profile" | "User";
  title: string;
  description: string;
  timestamp: string;
  read?: boolean;
  userId?: string;
  projectId?: string;
  invoiceId?: string;
  ticketId?: string;
  source?: "ai-studio" | "tools" | "projects" | "profile"; // Track where the activity originated
  userEmail?: string; // Store email for matching when userId is not available
};

export type DashboardData = {
  projects: Project[];
  invoices: Invoice[];
  tickets: Ticket[];
  activity: Activity[];
};

export type ToolHistoryItem = {
  id: string;
  tool: string;
  input: Record<string, string>;
  output: Record<string, unknown>;
  timestamp: string;
  summary?: string;
  userId?: string;
  source?: string;
  hiddenFromTools?: boolean;
};

export type ProjectHistoryItem = {
  id: string;
  action: string;
  input: Record<string, string>;
  output: Record<string, unknown>;
  timestamp: string;
  summary?: string;
  userId?: string;
  projectId?: string;
  hiddenFromHistory?: boolean; // If true, don't show in History section but keep for data tabs
};

export type ServiceType = "Web App" | "Mobile App" | "AI Agent";

export type UserServiceAssignment = {
  email: string;
  serviceType: ServiceType;
  assignedAt: string;
  projectId: string; // Generated project ID for this service
  progress?: number; // Progress percentage (0-100), defaults to 0
  dueDate?: string; // Due date in YYYY-MM-DD format
};

export type ProjectRequest = {
  id: string;
  serviceType: ServiceType;
  projectName: string;
  projectDescription: string;
  projectGoals?: string;
  targetAudience?: string;
  budgetRange?: string;
  timeline?: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  company?: string;
  additionalNotes?: string;
  status: "pending" | "confirmed" | "declined";
  submittedAt: string;
  userId?: string;
  userEmail?: string;
  projectId?: string;
  confirmedAt?: string;
  declinedAt?: string;
};

export type AgentRequest = {
  id: string;
  summary: string;
  idealOutcome?: string;
  contactEmail: string;
  userId?: string;
  status: "pending" | "replied" | "resolved";
  submittedAt: string;
  userEmail?: string;
  confirmedAt?: string;
  declinedAt?: string;
  projectId?: string; // Set when confirmed
};

export type AIChatMessage = {
  id: string;
  sender: "user" | "assistant";
  content: string;
  timestamp: string;
  apiResponseTime?: number; // Time in ms that API took to respond (for adaptive typing animation)
  audioUri?: string; // URI for audio file (for voice messages)
  transcribedText?: string; // Transcribed text from voice message
};

export type AutomationSuggestion = {
  id: string;
  title: string;
  summary: string;
  impact: "Low" | "Medium" | "High";
  effort: "Low" | "Medium" | "High";
  tools: string[];
};

export type AutomationPlaybook = {
  id: string;
  title: string;
  summary: string;
  scenario: string;
  steps: Array<{
    title: string;
    detail: string;
  }>;
  tools: string[];
  metrics: string[];
  followUps: string[];
  timestamp: string;
};

export type BrandingIdea = {
  id: string;
  name: string;
  tagline: string;
  archetype: string;
  tone: string;
  audience: string;
  mood: string;
  focus: string;
  keywords: string[];
  paletteLean: string;
  palette: Array<{ hex: string; usage: string }>;
  gradient: { from: string; to: string; usage: string };
  typography: string;
  iconIdea: string;
  patternIdea: string;
  motionConcept: string;
  activationIdea: string;
  oneLiner: string;
  elevatorPitch: string;
  positioningStatement: string;
  voicePillars: string[];
  socialCaption: string;
  hashtags: string[];
  cta: string;
  lockedVisuals: {
    palette: string[];
    gradient: { from: string; to: string };
    typography: string;
    iconIdea: string;
    paletteLean: string;
  };
};

export type User = {
  id: string;
  name: string;
  email: string;
  company?: string;
  role: string;
  avatar?: string | null;
  emailVerified?: boolean;
  verificationToken?: string;
  verificationExpiry?: string;
};

export type ClientTicket = {
  id: string;
  subject: string;
  message: string;
  status: "Open" | "In Progress" | "Resolved";
  userId: string;
  userName: string;
  userEmail: string;
  projectId?: string;
  projectName?: string;
  createdAt: string;
  updatedAt: string;
  replies: TicketReply[];
};

