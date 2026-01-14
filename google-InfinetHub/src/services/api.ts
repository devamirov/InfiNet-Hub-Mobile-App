import * as FileSystem from "expo-file-system/legacy";
import { Alert, Platform } from "react-native";
import { v4 as uuid } from "uuid";
import { AI_STUDIO_BACKEND_URL, USE_REAL_AI_BACKEND, TOOLS_BACKEND_URL, MAIN_BACKEND_URL } from "../config/api";
import type {
  Activity,
  AIChatMessage,
  AutomationSuggestion,
  AutomationPlaybook,
  DashboardData,
  Invoice,
  Project,
  ProjectHistoryItem,
  ProjectRequest,
  ToolHistoryItem,
  User
} from "@types";

// Helper function to check if error is quota exceeded
function isQuotaExceededError(response: Response | null, error: any): boolean {
  if (response?.status === 429) return true;
  if (error?.message?.toLowerCase().includes('quota')) return true;
  if (error?.message?.toLowerCase().includes('token limit')) return true;
  if (error?.message?.toLowerCase().includes('rate limit')) return true;
  return false;
}

// Helper function to check response for quota errors
function checkResponseForQuotaError(response: Response | null, error: any): boolean {
  return isQuotaExceededError(response, error);
}

// Show quota exceeded alert
function showQuotaExceededAlert() {
  Alert.alert(
    "Oops! Token Limit Reached",
    "Come back in 24 hours for a fresh refill!",
    [{ text: "OK" }]
  );
}

// Clean markdown formatting for better mobile readability
function cleanMarkdownForMobile(text: string): string {
  if (!text) return text;
  
  let cleaned = text;
  
  // Remove markdown headers (# ## ###) but keep the text
  cleaned = cleaned.replace(/^#{1,6}\s+(.+)$/gm, '$1');
  
  // ============================================
  // STEP 1: Make numbered list titles bold FIRST (before protecting bold/italic)
  // ============================================
  
  // Fix spacing issues - ensure space after colons in section headers
  // Pattern: "Section Title:1. Item" -> "Section Title:\n\n1. Item" (no space after colon)
  cleaned = cleaned.replace(/([A-Z][^:\n]+):(\d+\.\s)/g, '$1:\n\n$2');
  
  // Pattern: "Section Title: 1. Item" -> "Section Title:\n\n1. Item" (with space)
  cleaned = cleaned.replace(/([A-Z][^:\n]+):\s+(\d+\.\s)/g, '$1:\n\n$2');
  
  // Make numbered list titles bold - handle all variations
  // Pattern: "1. Title: Description" (same line, with space) -> "**1. Title:**\nDescription"
  cleaned = cleaned.replace(/^(\d+\.\s+[^:\n]+):\s+(.+)$/gm, (match, title, desc) => {
    if (!title.includes('**') && title.length < 150) {
      return `**${title}:**\n${desc}`;
    }
    return match;
  });
  
  // Pattern: "1. Title:Description" (same line, no space) -> "**1. Title:**\nDescription"
  // More aggressive: match any character after colon (not just non-space)
  cleaned = cleaned.replace(/^(\d+\.\s+[^:\n]+):([^\n]+)$/gm, (match, title, desc) => {
    // Skip if already bold or if desc is empty/whitespace
    if (!title.includes('**') && title.length < 150 && desc.trim().length > 0) {
      // Check if this wasn't already processed (desc doesn't start with **)
      if (!desc.trim().startsWith('**')) {
        return `**${title}:**\n${desc}`;
      }
    }
    return match;
  });
  
  // Pattern: "1. Title:" (title with colon, description on next line) -> "**1. Title:**"
  cleaned = cleaned.replace(/^(\d+\.\s+[^:\n]+):\s*$/gm, (match, title) => {
    if (!title.includes('**') && title.length < 150) {
      return `**${title}:**`;
    }
    return match;
  });
  
  // Pattern: "1. Title:" followed by description on next line -> "**1. Title:**\nDescription"
  cleaned = cleaned.replace(/^(\d+\.\s+[^:\n]+):\s*\n\s*([^\n]+)/gm, (match, title, desc) => {
    if (!title.includes('**') && title.length < 150) {
      return `**${title}:**\n${desc}`;
    }
    return match;
  });
  
  // Catch-all: "1. Title: Description" -> "**1. Title:**\nDescription" (any remaining cases)
  cleaned = cleaned.replace(/(\d+\.\s+[^:\n]+):\s*([^\n]+)/g, (match, title, desc) => {
    if (!title.includes('**') && title.length < 150) {
      return `**${title}:**\n${desc}`;
    }
    return match;
  });
  
  // ============================================
  // STEP 2: Protect existing bold/italic markdown
  // ============================================
  
  // Protect bold (**text**)
  const boldPlaceholders: string[] = [];
  const italicPlaceholders: string[] = [];
  
  cleaned = cleaned.replace(/\*\*(.*?)\*\*/g, (match, content) => {
    const placeholder = `__BOLD_${boldPlaceholders.length}__`;
    boldPlaceholders.push(match);
    return placeholder;
  });
  
  // Protect italic (*text*) - but only if it's properly paired
  cleaned = cleaned.replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g, (match, content) => {
    const placeholder = `__ITALIC_${italicPlaceholders.length}__`;
    italicPlaceholders.push(match);
    return placeholder;
  });
  
  // ============================================
  // STEP 3: Convert markdown list asterisks to bullet points FIRST (before removing standalone asterisks)
  // ============================================
  
  // Convert markdown list items with asterisks to bullet points, preserving indentation
  // CRITICAL: This must happen FIRST, before removing standalone asterisks
  // Pattern: Any line starting with optional spaces + asterisk + one or more spaces + text
  // This catches both indented ("    *   text") and non-indented ("* text") list items
  cleaned = cleaned.replace(/^(\s*)\*\s+(.+)$/gm, '$1• $2');
  
  // ============================================
  // STEP 4: Remove standalone asterisks (but preserve bullet points we just created)
  // ============================================
  
  // Remove asterisks before quotes (most common case: '* "text"')
  cleaned = cleaned.replace(/\*(\s*)(["'`])/g, '$2');
  
  // Remove asterisks at start of line (like "*Most Importantly:") - but skip if already converted to bullet
  cleaned = cleaned.replace(/^(\s*)\*([A-Z][^\n:•]+):/gm, '$1$2:');
  
  // Remove asterisks at start of line (general case) - only if NOT followed by space (list items already converted)
  cleaned = cleaned.replace(/^(\s*)\*([^\s\n*()•])/gm, '$1$2');
  
  // Remove asterisks after newline - only if NOT followed by space (list items already converted)
  cleaned = cleaned.replace(/\n(\s*)\*([^\s\n*()•])/g, '\n$1$2');
  
  // Remove asterisks after space - only if NOT followed by space (list items already converted)
  cleaned = cleaned.replace(/([^*\s•])\s+\*([^\s\n*()•])/g, '$1 $2');
  
  // Remove asterisks at end of words/text
  cleaned = cleaned.replace(/([a-zA-Z0-9])\*(\s|$|[.,!?;:\n])/g, '$1$2');
  
  // CRITICAL: Remove asterisks from Arabic text (Arabic Unicode range: \u0600-\u06FF)
  // Remove asterisks after Arabic characters
  cleaned = cleaned.replace(/([\u0600-\u06FF])\s*\*\s*\*/g, '$1');  // Remove ** after Arabic
  cleaned = cleaned.replace(/([\u0600-\u06FF])\s*\*/g, '$1');       // Remove * after Arabic
  // Remove asterisks before Arabic characters
  cleaned = cleaned.replace(/\*\s*\*\s*([\u0600-\u06FF])/g, '$1');   // Remove ** before Arabic
  cleaned = cleaned.replace(/\*\s*([\u0600-\u06FF])/g, '$1');      // Remove * before Arabic
  // Remove asterisks at end of Arabic sentences
  cleaned = cleaned.replace(/([\u0600-\u06FF])\*\s*\./g, '$1.');    // Remove * before period after Arabic
  cleaned = cleaned.replace(/([\u0600-\u06FF])\*\s*،/g, '$1،');     // Remove * before Arabic comma
  cleaned = cleaned.replace(/([\u0600-\u06FF])\*\s*。/g, '$1。');    // Remove * before full stop
  // Remove patterns like "text**." or "text*." in Arabic
  cleaned = cleaned.replace(/([\u0600-\u06FF])\*\*\./g, '$1.');     // Remove ** before period
  cleaned = cleaned.replace(/([\u0600-\u06FF])\*\./g, '$1.');      // Remove * before period
  cleaned = cleaned.replace(/([\u0600-\u06FF])\*\*،/g, '$1،');      // Remove ** before Arabic comma
  cleaned = cleaned.replace(/([\u0600-\u06FF])\*،/g, '$1،');       // Remove * before Arabic comma
  // Remove standalone asterisks in Arabic text
  cleaned = cleaned.replace(/([\u0600-\u06FF])\s+\*\s+([\u0600-\u06FF])/g, '$1 $2'); // Remove * between Arabic words
  
  // Remove asterisks in parentheses
  cleaned = cleaned.replace(/\(\s*\*\s*\)/g, '()');
  
  // Remove any remaining standalone asterisks (catch-all) - but preserve bullet points
  cleaned = cleaned.replace(/([^*\s()•])\*([^*\s()•])/g, '$1$2');
  
  // ============================================
  // STEP 5: Restore protected bold/italic
  // ============================================
  
  // Restore protected bold markdown
  boldPlaceholders.forEach((placeholder, index) => {
    cleaned = cleaned.replace(`__BOLD_${index}__`, placeholder);
  });
  
  // Restore protected italic markdown
  italicPlaceholders.forEach((placeholder, index) => {
    cleaned = cleaned.replace(`__ITALIC_${index}__`, placeholder);
  });
  
  // Remove code blocks (```code```) - replace with empty string or newline for spacing
  cleaned = cleaned.replace(/```[\s\S]*?```/g, '\n');
  
  // Remove inline code (`code`) but keep the text
  cleaned = cleaned.replace(/`([^`]+)`/g, '$1');
  
  // Remove any remaining standalone backticks (not part of code blocks)
  // This catches cases like "wrap it in backticks (`)" where backtick is shown as example
  cleaned = cleaned.replace(/`/g, '');
  
  // Remove links but keep text [text](url) -> text
  cleaned = cleaned.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1');
  
  // ============================================
  // Remove instruction placeholders and internal AI instructions
  // ============================================
  
  // 1. Remove brackets with instructions: [instruction text]
  // Catches patterns like [User Name/Sir/Ma'am/ etc. - if known, otherwise just "How can I help you?"]
  const instructionKeywords = [
    'if known', 'otherwise', 'etc\\.', 'User Name', 'Sir', 'Ma\'am', 'instruction', 
    'placeholder', 'template', 'optional', 'required', 'example', 'note:', 'replace',
    'insert', 'use', 'available', 'unknown', 'known', 'if available', 'if provided'
  ];
  const bracketPattern = new RegExp(`\\[[^\\]]*(?:${instructionKeywords.join('|')})[^\\]]*\\]`, 'gi');
  cleaned = cleaned.replace(bracketPattern, '');
  
  // 2. Remove parentheses with instructions: (instruction text)
  const parenPattern = new RegExp(`\\([^\\)]*(?:${instructionKeywords.join('|')})[^\\)]*\\)`, 'gi');
  cleaned = cleaned.replace(parenPattern, '');
  
  // 3. Remove template placeholders: {variable}, {{variable}}, {if known}, etc.
  cleaned = cleaned.replace(/\{\{[^\}]+\}\}/g, ''); // {{variable}}
  cleaned = cleaned.replace(/\{[^\}]*(?:if|otherwise|known|unknown|optional|required|variable|placeholder|template|User|Name)[^\}]*\}/gi, ''); // {instruction}
  
  // 4. Remove meta-commentary patterns (Note:, Important:, etc.)
  const metaCommentaryPatterns = [
    /^Note:\s*[^\n]*/gmi,
    /^Important:\s*[^\n]*/gmi,
    /^Remember:\s*[^\n]*/gmi,
    /^Please note:\s*[^\n]*/gmi,
    /^Keep in mind:\s*[^\n]*/gmi,
    /^As a reminder:\s*[^\n]*/gmi,
    /^Here's the prompt:\s*/gi,
    /^The following prompt will work:\s*/gi,
    /^Use this prompt:\s*/gi,
    /^You can use this:\s*/gi
  ];
  metaCommentaryPatterns.forEach(pattern => {
    cleaned = cleaned.replace(pattern, '');
  });
  
  // 5. Remove standalone instruction phrases (without brackets/parentheses)
  // These appear as part of sentences but are actually instructions
  const standalonePhrases = [
    /\bif known, otherwise[^.!?]*/gi,
    /\buse name if available[^.!?]*/gi,
    /\boptional: [^.!?]*/gi,
    /\breplace with[^.!?]*/gi,
    /\binsert here[^.!?]*/gi,
    /\bif provided[^.!?]*/gi
  ];
  standalonePhrases.forEach(pattern => {
    cleaned = cleaned.replace(pattern, '');
  });
  
  // Clean up spaces left by removed placeholders
  // BUT preserve newlines - don't collapse them to single spaces
  cleaned = cleaned.replace(/[ \t]{2,}/g, ' '); // Replace multiple spaces/tabs with single space (but not newlines)
  cleaned = cleaned.replace(/\s+([,.!?;:])/g, '$1'); // Remove space before punctuation
  cleaned = cleaned.replace(/([,.!?;:])\s{2,}/g, '$1 '); // Fix spacing after punctuation
  
  // Ensure proper line breaks: Add newline after list items, colons in lists, etc.
  // Pattern: "Category: Description" should have newline after if it's part of a list
  cleaned = cleaned.replace(/([A-Z][^:]+):\s+([^\n]+?)(?=\n[A-Z][^:]+:|$)/g, '$1:\n$2');
  
  // CRITICAL: Ensure numbered list items are on separate lines with proper spacing
  // Pattern: "text. 1. item" -> "text.\n\n1. item"
  cleaned = cleaned.replace(/([^.\n])\s+(\d+\.\s)/g, '$1\n\n$2');
  
  // Pattern: "1. item text. 2. item" -> "1. item text.\n\n2. item"
  cleaned = cleaned.replace(/(\d+\.\s[^\n]+?)\s+(\d+\.\s)/g, '$1\n\n$2');
  
  // CRITICAL: Ensure numbered list items are on separate lines with proper spacing
  // Pattern: "text. 1. item" -> "text.\n\n1. item"
  cleaned = cleaned.replace(/([^.\n])\s+(\d+\.\s)/g, '$1\n\n$2');
  
  // Pattern: "1. item text. 2. item" -> "1. item text.\n\n2. item"
  cleaned = cleaned.replace(/(\d+\.\s[^\n]+?)\s+(\d+\.\s)/g, '$1\n\n$2');
  
  // Pattern: "1. Title: Description" -> "**1. Title:**\nDescription" (if not already bold, catch-all for any remaining cases)
  cleaned = cleaned.replace(/(\d+\.\s+[^:\n]+):\s*([^\n]+)/g, (match, title, desc) => {
    // If title is not already bold, make it bold
    if (!title.includes('**') && title.length < 150) {
      return `**${title}:**\n${desc}`;
    }
    return match;
  });
  
  // Pattern: "1. Title:Description" (no space after colon) -> "**1. Title:**\nDescription" (catch-all)
  cleaned = cleaned.replace(/(\d+\.\s+[^:\n]+):([^\s\n][^\n]+)/g, (match, title, desc) => {
    if (!title.includes('**') && title.length < 150) {
      return `**${title}:**\n${desc}`;
    }
    return match;
  });
  
  // Pattern: "1. Item text. Next sentence" -> "1. Item text.\n\nNext sentence" (if next sentence starts with capital)
  cleaned = cleaned.replace(/(\d+\.\s[^\n]+?[.!?])\s+([A-Z][a-z])/g, '$1\n\n$2');
  
  // ============================================
  // Convert markdown lists to simple bullets
  // ============================================
  
  // Convert numbered lists: 1. 2. 3. -> keep as is (already handled above)
  // No change needed for numbered lists
  
  // Convert bullet lists: - * + -> • (handle all variations)
  // CRITICAL: Convert markdown list asterisks to bullet points, preserving indentation
  // Pattern 1: Indented list items: "    *   text" -> "    • text" (preserve indentation)
  cleaned = cleaned.replace(/^(\s+)\*\s+(.+)$/gm, '$1• $2');
  // Pattern 2: Standard bullets with space: "- item", "* item", "+ item" (no indentation)
  cleaned = cleaned.replace(/^\s*[-*+]\s+(.+)$/gm, '• $1');
  
  // Pattern 2: Asterisk without space at line start: "*item" or "*...or"
  cleaned = cleaned.replace(/^(\s*)\*([^\s*].+)$/gm, '$1• $2');
  
  // Pattern 3: Asterisk without space after newline: "\n*item"
  cleaned = cleaned.replace(/\n(\s*)\*([^\s*].+)/g, '\n$1• $2');
  
  // Pattern 4: Asterisk before quotes: '* "text"' -> '• "text"'
  cleaned = cleaned.replace(/^(\s*)\*(\s*)(["'`])(.+)$/gm, '$1• $3$4');
  cleaned = cleaned.replace(/\n(\s*)\*(\s*)(["'`])(.+)/g, '\n$1• $3$4');
  
  // Pattern 5: Indented bullets with leading spaces: " * item"
  cleaned = cleaned.replace(/^(\s+)\*(\s+)(.+)$/gm, '$1• $3');
  
  // Pattern 6: Bullets in middle of paragraph (space + asterisk + space/text)
  cleaned = cleaned.replace(/\s+\*(\s+)([A-Z])/g, ' • $2'); // Space + asterisk + space + capital
  cleaned = cleaned.replace(/\s+\*([^\s*])/g, ' • $1'); // Space + asterisk + non-space char
  
  // ============================================
  // Final cleanup: Remove any remaining standalone asterisks
  // ============================================
  
  // Remove asterisks at end of words (before whitespace, punctuation, or end of line)
  cleaned = cleaned.replace(/([a-zA-Z0-9])\*(\s|$|[.,!?;:\n])/g, '$1$2');
  
  // Remove asterisks between words (catch-all for edge cases)
  cleaned = cleaned.replace(/([^*\s])\*([^*\s])/g, '$1$2');
  
  // Remove any remaining standalone asterisks (safety net)
  cleaned = cleaned.replace(/\s+\*\s+/g, ' '); // Space + asterisk + space
  cleaned = cleaned.replace(/\s+\*/g, ' '); // Space + asterisk at end
  cleaned = cleaned.replace(/\*\s+/g, ''); // Asterisk + space at start (shouldn't happen after bullet conversion)
  
  // Clean up extra whitespace BUT preserve intentional line breaks
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n'); // Max 2 consecutive newlines
  cleaned = cleaned.replace(/[ \t]{2,}/g, ' '); // Multiple spaces/tabs to single space (but preserve newlines)
  
  // FINAL PASS: Ensure numbered list items are properly separated (run this last)
  // Pattern: "1. Item text. 2. Next item" -> "1. Item text.\n\n2. Next item"
  cleaned = cleaned.replace(/(\d+\.\s[^\n]+?)(\s+)(\d+\.\s)/g, '$1\n\n$3');
  
  // Pattern: "text. 1. First item" -> "text.\n\n1. First item"
  cleaned = cleaned.replace(/([.!?])\s+(\d+\.\s)/g, '$1\n\n$2');
  
  // Pattern: "1. Title: Description text" -> "1. Title:\nDescription text"
  cleaned = cleaned.replace(/(\d+\.\s[^:\n]+):\s+([^\n]+)/g, '$1:\n$2');
  
  // Ensure numbered items are separated from following paragraphs
  // Pattern: "1. Item description. Next paragraph" -> "1. Item description.\n\nNext paragraph"
  cleaned = cleaned.replace(/(\d+\.\s[^\n]+?[.!?])\s+([A-Z][a-z])/g, '$1\n\n$2');
  
  // Ensure list items have proper spacing
  // Add newline before bullet points if they're on the same line as previous text
  cleaned = cleaned.replace(/([^.\n])\s+(•\s)/g, '$1\n\n$2'); // Add double newline before bullets
  
  // Ensure category:description patterns have proper line breaks
  // Pattern: "Category: Description text" -> "Category:\nDescription text"
  cleaned = cleaned.replace(/([A-Z][^:]+):\s+([^\n]+?)(?=\n[A-Z][^:]+:|$)/g, '$1:\n$2'); // Add newline after category:description
  
  // Final cleanup: ensure no more than 2 consecutive newlines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  
  cleaned = cleaned.trim();
  
  return cleaned;
}

type LoginResponse = {
  token: string;
  user: User;
};

// Helper function for uploading files to tools backend (multipart/form-data)
async function uploadFileToToolsBackend<T>(
  endpoint: string,
  imageUri: string,
  fileName: string,
  formData: Record<string, string | number | boolean>,
  token?: string | null
): Promise<T> {
  try {
    // Read the image file as base64
    const base64 = await FileSystem.readAsStringAsync(imageUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    // Get file extension and MIME type
    const extension = fileName.split('.').pop()?.toLowerCase() || 'jpg';
    const mimeTypes: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      bmp: 'image/bmp',
      tiff: 'image/tiff',
    };
    const mimeType = mimeTypes[extension] || 'image/jpeg';

    // Create FormData
    const formDataObj = new FormData();
    
    // Add the image file
    if (Platform.OS === 'web') {
      // Web: Convert base64 to Blob
      const byteCharacters = atob(base64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: mimeType });
      formDataObj.append('image', blob, fileName);
    } else {
      // Native: Use URI format for React Native FormData
      formDataObj.append('image', {
        uri: imageUri,
        name: fileName,
        type: mimeType,
      } as any);
    }

    // Add other form fields
    Object.entries(formData).forEach(([key, value]) => {
      formDataObj.append(key, String(value));
    });

    const headers: HeadersInit = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    // Don't set Content-Type for FormData - let the browser/runtime set it with boundary

    const response = await fetch(`${TOOLS_BACKEND_URL}${endpoint}`, {
      method: 'POST',
      headers,
      body: formDataObj,
    });

    if (!response.ok) {
      const contentType = response.headers.get('content-type');
      let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      
      if (contentType && contentType.includes('application/json')) {
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorData.message || errorMessage;
        } catch (e) {
          // JSON parsing failed
        }
      }
      
      throw new Error(errorMessage);
    }

    return await response.json();
  } catch (error: any) {
    // Error is handled by UI (alerts), no need to log to console
    throw error;
  }
}

// Helper function for making tool API calls to the real backend
async function callToolsBackend<T>(
  endpoint: string,
  method: 'GET' | 'POST',
  body?: any,
  token?: string | null
): Promise<T> {
  try {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };
    
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${TOOLS_BACKEND_URL}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    // Check if response is OK
    if (!response.ok) {
      // Try to parse error as JSON, but handle HTML error pages
      const contentType = response.headers.get('content-type');
      let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      
      if (contentType && contentType.includes('application/json')) {
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorData.message || errorMessage;
        } catch (e) {
          // JSON parsing failed, use default message
        }
      } else {
        // Response is HTML or plain text (like 503 error page)
        const text = await response.text().catch(() => '');
        if (text.includes('503') || text.includes('Service Unavailable')) {
          errorMessage = 'Service temporarily unavailable. Please try again in a moment.';
        }
      }
      
      throw new Error(errorMessage);
    }

    return await response.json();
  } catch (error: any) {
    // Error is handled by UI (alerts), no need to log to console
    // Re-throw with a more user-friendly message if needed
    if (error.message) {
      throw error;
    }
    throw new Error(error.message || 'Failed to connect to the server. Please check your internet connection.');
  }
}

// Helper function for making auth API calls to the real backend
async function callAuthBackend<T>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  body?: any,
  token?: string | null
): Promise<T> {
  try {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };
    
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${MAIN_BACKEND_URL}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    // Check if response is OK
    if (!response.ok) {
      const contentType = response.headers.get('content-type');
      let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      
      if (contentType && contentType.includes('application/json')) {
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorData.message || errorMessage;
        } catch (e) {
          // JSON parsing failed, use default message
        }
      }
      
      // Include status code in error message for proper detection
      const error = new Error(errorMessage);
      (error as any).status = response.status;
      throw error;
    }

    return await response.json();
  } catch (error: any) {
    if (error.message) {
      throw error;
    }
    throw new Error(error.message || 'Failed to connect to the server. Please check your internet connection.');
  }
}

export const api = {
  async login(email: string, password: string) {
    try {
      const response = await callAuthBackend<{ token: string; user: User }>("/api/auth/login", "POST", { email, password });
      return {
        ok: true,
        data: {
          token: response.token,
          user: response.user
        } as LoginResponse,
        status: 200
      };
    } catch (error: any) {
      // Extract error message and status code from backend response
      let errorMessage = error.message || 'Login failed';
      let statusCode = error.status || 500;
      
      // If status code is not in error object, try to detect from message
      if (!error.status) {
        if (errorMessage.includes('401') || errorMessage.toLowerCase().includes('invalid credentials')) {
          statusCode = 401;
        } else if (errorMessage.includes('403') || errorMessage.toLowerCase().includes('verify')) {
          statusCode = 403;
        }
      }
      
      return {
        ok: false,
        data: {} as LoginResponse,
        status: statusCode,
        message: errorMessage
      };
    }
  },
  async register(payload: { name: string; email: string; password: string; company?: string }) {
    try {
      const response = await callAuthBackend<{ message: string; requiresVerification?: boolean }>("/api/auth/register", "POST", payload);
      return {
        ok: true,
        data: {
          requiresVerification: response.requiresVerification || true,
          message: response.message
        } as LoginResponse & { requiresVerification?: boolean; message?: string },
        status: 201
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {} as LoginResponse & { requiresVerification?: boolean; message?: string },
        status: error.message?.includes('400') ? 400 : 500,
        message: error.message || 'Registration failed'
      };
    }
  },
  async verifyEmail(code: string, email: string) {
    try {
      const response = await callAuthBackend<{ message: string }>("/api/auth/verify-email", "POST", { code, email });
      return {
        ok: true,
        data: { message: response.message } as { message: string },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {} as { message: string },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Email verification failed'
      };
    }
  },
  async resendVerificationEmail(email: string) {
    try {
      const response = await callAuthBackend<{ message: string }>("/api/auth/resend-verification", "POST", { email });
      return {
        ok: true,
        data: { message: response.message } as { message: string },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {} as { message: string },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to resend verification email'
      };
    }
  },
  async requestPasswordReset(email: string, newPassword: string) {
    try {
      const response = await callAuthBackend<{ message?: string; error?: string }>("/api/auth/request-password-reset", "POST", { email, newPassword });
      return {
        ok: true,
        data: { message: response.message || response.error || 'Password reset code sent' } as { message: string },
        status: 200
      };
    } catch (error: any) {
      // Extract error message from response
      const errorMessage = error.message || error.error || 'Failed to request password reset';
      return {
        ok: false,
        data: {} as { message: string },
        status: error.status || (error.message?.includes('400') ? 400 : 500),
        message: errorMessage
      };
    }
  },
  async confirmPasswordReset(email: string, code: string, newPassword: string) {
    try {
      const response = await callAuthBackend<{ message: string }>("/api/auth/confirm-password-reset", "POST", { email, code, newPassword });
      return {
        ok: true,
        data: { message: response.message } as { message: string },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {} as { message: string },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to reset password'
      };
    }
  },
  async fetchProfile(token: string) {
    try {
      const user = await callAuthBackend<User>("/api/auth/profile", "GET", undefined, token);
      return {
        ok: true,
        data: user,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {} as User,
        status: error.message?.includes('401') ? 401 : error.message?.includes('403') ? 403 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to fetch profile'
      };
    }
  },
  async updateProfile(token: string, updates: Partial<User>) {
    try {
      const user = await callAuthBackend<User>("/api/auth/profile", "PUT", updates, token);
      return {
        ok: true,
        data: user,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {} as User,
        status: error.message?.includes('400') ? 400 : error.message?.includes('401') ? 401 : error.message?.includes('403') ? 403 : 500,
        message: error.message || 'Failed to update profile'
      };
    }
  },
  async changePassword(token: string, currentPassword: string, newPassword: string) {
    try {
      const response = await callAuthBackend<{ success: boolean; message?: string }>("/api/auth/change-password", "POST", { currentPassword, newPassword }, token);
      return {
        ok: true,
        data: { success: response.success } as { success: boolean },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false } as { success: boolean },
        status: error.message?.includes('400') ? 400 : error.message?.includes('401') ? 401 : error.message?.includes('403') ? 403 : 500,
        message: error.message || 'Failed to change password'
      };
    }
  },
  async deleteAccount(token: string) {
    try {
      const response = await callAuthBackend<{ success: boolean; message?: string }>("/api/auth/account", "DELETE", undefined, token);
      return {
        ok: true,
        data: { success: response.success } as { success: boolean },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false } as { success: boolean },
        status: error.message?.includes('400') ? 400 : error.message?.includes('401') ? 401 : error.message?.includes('403') ? 403 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to delete account'
      };
    }
  },
  async fetchDashboard(token?: string | null) {
    try {
      const response = await callAuthBackend<DashboardData>("/api/dashboard", "GET", undefined, token ?? null);
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { projects: [], invoices: [], tickets: [], activity: [] } as DashboardData,
        status: error.status || 500,
        message: error.message || 'Failed to fetch dashboard'
      };
    }
  },
  async fetchChatMessages(token: string | null, reset: boolean = false) {
    // Use backend endpoint
    return this.fetchChatHistory(token, { reset });
  },
  async sendChatMessage(token: string | null, message: string, clearHistory: boolean = false, conversationHistory: AIChatMessage[] = []) {
    // Use real backend if enabled
    if (USE_REAL_AI_BACKEND) {
      // Retry logic for network failures
      let lastError: any;
      const maxRetries = 2;
      
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        let timeoutId: NodeJS.Timeout | null = null;
        let response: Response | null = null;
        try {
          // Add timeout (60 seconds - matches backend timeout)
          const controller = new AbortController();
          timeoutId = setTimeout(() => controller.abort(), 60000);
          
          response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/chat`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message,
              conversationHistory: conversationHistory.map(msg => ({
                role: msg.sender === 'user' ? 'user' : 'assistant',
                content: msg.content
              }))
            }),
            signal: controller.signal
          });
          
          if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }

        if (!response.ok) {
          // Parse error response
          let errorData: any = {};
          try {
            errorData = await response.json();
          } catch (e) {
            // If JSON parsing fails, use default
          }
          
          if (checkResponseForQuotaError(response, errorData)) {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { messages: [] },
              status: 429,
              message: errorData.message || "Oops! You've reached today's token limit. Come back in 24 hours for a fresh refill!"
            };
          }
          
          // Handle 503 Service Unavailable specifically
          if (response.status === 503) {
            return {
              ok: false,
              data: { messages: [] },
              status: 503,
              message: errorData.message || errorData.error || 'Service temporarily unavailable. Please try again in a moment.'
            };
          }
          
          // For other errors, return error with message from backend
          return {
            ok: false,
            data: { messages: [] },
            status: response.status,
            message: errorData.message || errorData.error || 'Failed to send message'
          };
        }

        const data = await response.json();
        const newMessage: AIChatMessage = {
          id: `msg-${Date.now()}`,
          sender: 'assistant',
          content: cleanMarkdownForMobile(data.response),
          timestamp: data.timestamp || new Date().toISOString()
        };

          return {
            ok: true,
            data: { messages: [...conversationHistory, { id: `msg-${Date.now()}-user`, sender: 'user' as const, content: message, timestamp: new Date().toISOString() }, newMessage] },
            status: response.status
          };
        } catch (error: any) {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
          lastError = error;
          
          // Don't retry on quota errors or abort errors
          if (checkResponseForQuotaError(null, error)) {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { messages: [] },
              status: 429,
              message: 'Token limit reached'
            };
          }
          
          if (error.name === 'AbortError' || error.message?.includes('timeout') || error.message?.includes('Aborted') || error.message === 'Aborted') {
            // Don't retry on timeout/abort
            return {
              ok: false,
              data: { messages: [] },
              status: 408,
              message: 'Request timed out. Please check your connection and try again.'
            };
          }
          
          // Retry on network errors (Network request failed, fetch failed, etc.)
          const isNetworkError = error.message?.includes('Network request failed') || 
                                error.message?.includes('fetch failed') ||
                                error.message?.includes('Failed to fetch') ||
                                error.name === 'TypeError';
          
          if (isNetworkError && attempt < maxRetries) {
            // Wait before retry (exponential backoff: 1s, 2s)
            const backoffMs = Math.pow(2, attempt) * 1000;
            if (__DEV__) {
              console.log(`Network error, retrying in ${backoffMs}ms... (attempt ${attempt + 1}/${maxRetries + 1})`);
            }
            await new Promise(resolve => setTimeout(resolve, backoffMs));
            continue;
          }
          
          // All retries exhausted or non-retryable error
          if (__DEV__) {
            console.error('Chat message error:', error.message || error);
          }
          
          // Return error with more specific message for 503
          const statusCode = response?.status || (isNetworkError ? 503 : 500);
          let errorMessage = error.message || 'Failed to send message';
          
          if (statusCode === 503) {
            errorMessage = 'Service temporarily unavailable. The AI service may be down or overloaded. Please try again in a moment.';
          } else if (isNetworkError) {
            errorMessage = 'Network error. Please check your internet connection and try again.';
          }
          
          return {
            ok: false,
            data: { messages: [] },
            status: statusCode,
            message: errorMessage
          };
        }
      }
      
      // Should never reach here, but just in case
      return {
        ok: false,
        data: { messages: [] },
        status: 500,
        message: lastError?.message || 'Failed to send message'
      };
    }
    
    // If USE_REAL_AI_BACKEND is false, return error (backend is required)
    return {
      ok: false,
      data: { messages: [] },
      status: 503,
      message: 'AI backend is not available. Please enable USE_REAL_AI_BACKEND.'
    };
  },
  async sendVoiceMessage(token: string | null, audioUri: string, conversationHistory: AIChatMessage[] = []) {
    // Use real backend if enabled
    if (USE_REAL_AI_BACKEND) {
      let lastError: any;
      const maxRetries = 2;
      
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        let timeoutId: NodeJS.Timeout | null = null;
        try {
          // Read the audio file as base64 first to ensure it's accessible
          const audioBase64 = await FileSystem.readAsStringAsync(audioUri, {
            encoding: 'base64'
          });
          
          // Get file extension to determine MIME type
          const fileExtension = audioUri.split('.').pop()?.toLowerCase() || 'webm';
          const mimeType = fileExtension === 'm4a' ? 'audio/m4a' : 
                          fileExtension === 'mp3' ? 'audio/mp3' : 
                          fileExtension === 'wav' ? 'audio/wav' : 
                          'audio/webm';
          
          // Create FormData for React Native
          // Convert base64 back to blob/buffer for multer
          // React Native FormData with URI should work, but let's also try with base64
          const formData = new FormData();
          
          // Try using the URI approach first (this should work with multer)
          formData.append('audio', {
            uri: audioUri,
            type: mimeType,
            name: `voice.${fileExtension}`
          } as any);
          
          formData.append('conversationHistory', JSON.stringify(conversationHistory.map(msg => ({
            role: msg.sender === 'user' ? 'user' : 'assistant',
            content: msg.content
          }))));
          formData.append('voice', 'alloy'); // Default voice for TTS
          
          if (__DEV__) {
            console.log('Sending voice message:', { 
              audioUri: audioUri.substring(0, 50) + '...', 
              mimeType, 
              fileExtension,
              fileSize: audioBase64.length,
              hasUri: !!audioUri
            });
          }
          
          // Add timeout (10 minutes - supports very long voice messages up to 60 minutes)
          const controller = new AbortController();
          timeoutId = setTimeout(() => controller.abort(), 600000);
          
          const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/voice`, {
            method: 'POST',
            body: formData as any,
            signal: controller.signal
          });
          
          if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }

          if (!response.ok) {
            // Try to get error message from response
            let errorMessage = `API error: ${response.status}`;
            try {
              const errorData = await response.json();
              errorMessage = errorData.message || errorData.error || errorMessage;
              if (__DEV__) {
                console.error('Voice API error response:', errorData);
              }
            } catch (e) {
              try {
                const errorText = await response.text();
                if (__DEV__) {
                  console.error('Voice API error text:', errorText);
                }
              } catch (textError) {
                // Ignore text read errors
              }
            }
            
            if (checkResponseForQuotaError(response, null)) {
              showQuotaExceededAlert();
              return {
                ok: false,
                data: { 
                  textResponse: '',
                  transcribedText: '',
                  audioResponse: null,
                  timestamp: new Date().toISOString()
                },
                status: 429,
                message: 'Token limit reached'
              };
            }
            throw new Error(errorMessage);
          }

          const data = await response.json();
          
          return {
            ok: true,
            data: {
              textResponse: data.textResponse || '',
              transcribedText: data.transcribedText || '',
              audioResponse: data.audioResponse || null,
              timestamp: data.timestamp || new Date().toISOString()
            },
            status: response.status
          };
        } catch (error: any) {
          if (timeoutId) {
            clearTimeout(timeoutId);
          }
          lastError = error;
          
          if (checkResponseForQuotaError(null, error)) {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { 
                textResponse: '',
                transcribedText: '',
                audioResponse: null,
                timestamp: new Date().toISOString()
              },
              status: 429,
              message: 'Token limit reached'
            };
          }
          
          if (error.name === 'AbortError' || error.message?.includes('timeout') || error.message?.includes('Aborted') || error.message === 'Aborted') {
            return {
              ok: false,
              data: { 
                textResponse: '',
                transcribedText: '',
                audioResponse: null,
                timestamp: new Date().toISOString()
              },
              status: 408,
              message: 'Request timed out. Please check your connection and try again.'
            };
          }
          
          const isNetworkError = error.message?.includes('Network request failed') || 
                                error.message?.includes('fetch failed') ||
                                error.message?.includes('Failed to fetch') ||
                                error.name === 'TypeError';
          
          if (isNetworkError && attempt < maxRetries) {
            const backoffMs = Math.pow(2, attempt) * 1000;
            if (__DEV__) {
              console.log(`Network error, retrying in ${backoffMs}ms... (attempt ${attempt + 1}/${maxRetries + 1})`);
            }
            await new Promise(resolve => setTimeout(resolve, backoffMs));
            continue;
          }
          
          if (__DEV__) {
            console.error('Voice message error:', error.message || error);
          }
          
          return {
            ok: false,
            data: { 
              textResponse: '',
              transcribedText: '',
              audioResponse: null,
              timestamp: new Date().toISOString()
            },
            status: isNetworkError ? 503 : 500,
            message: isNetworkError 
              ? 'Network error. Please check your internet connection and try again.'
              : (error.message || 'Failed to send voice message')
          };
        }
      }
      
      return {
        ok: false,
        data: { 
          textResponse: '',
          transcribedText: '',
          audioResponse: null,
          timestamp: new Date().toISOString()
        },
        status: 500,
        message: lastError?.message || 'Failed to send voice message'
      };
    }

    return {
      ok: false,
      data: { 
        textResponse: 'Voice messages require the real backend to be enabled.',
        transcribedText: '',
        audioResponse: null,
        timestamp: new Date().toISOString()
      },
      status: 503,
      message: 'Voice messages require real backend (USE_REAL_AI_BACKEND must be true)'
    };
  },
  async generateContent(token: string | null, payload: { type: string; topic: string; tone: string }) {
    // Route to real backend for blog and social content
    if (USE_REAL_AI_BACKEND && (payload.type === "blog" || payload.type === "social")) {
      const controller = new AbortController();
      let timeoutId: NodeJS.Timeout | null = null;
      
      try {
        const endpoint = payload.type === "blog" 
          ? `${AI_STUDIO_BACKEND_URL}/api/ai/blog`
          : `${AI_STUDIO_BACKEND_URL}/api/ai/social`;
        
        const requestBody = payload.type === "blog"
          ? { topic: payload.topic, tone: payload.tone, length: "medium", style: "article" }
          : { topic: payload.topic, tone: payload.tone, platform: "general", hashtags: true };
        
        // Add timeout (60 seconds for content generation)
        timeoutId = setTimeout(() => controller.abort(), 60000);
        
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });
        
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }

        if (response.ok) {
          const data = await response.json();
          return { ok: true, data: { content: data.content }, status: response.status };
        }
        
        // Handle rate limit errors (user's daily limit)
        if (response.status === 429) {
          const errorText = await response.text();
          let errorData: any = {};
          try {
            errorData = JSON.parse(errorText);
          } catch (parseError) {
            // If JSON parsing fails, treat as generic quota error
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // If it's a rate limit error, show the specific message from backend
          // Check error field first (case-insensitive), then check message content
          const isRateLimitError = errorData.error?.toLowerCase() === 'rate limit exceeded' || 
                                   errorData.error?.toLowerCase() === 'rate limit' ||
                                   (errorData.message && (
                                     errorData.message.includes("daily limit of 5") ||
                                     errorData.message.includes("You've reached your daily limit")
                                   ));
          
          if (isRateLimitError && errorData.message) {
            Alert.alert(
              "Daily Limit Reached",
              errorData.message,
              [{ text: "OK" }]
            );
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: errorData.message
            };
          }
          
          // If it's an API quota error (all keys exhausted)
          // Only check for Quota exceeded error type, not message content (to avoid false positives)
          if (errorData.error?.toLowerCase() === 'quota exceeded') {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // Fallback: if we have a message, show it
          if (errorData.message) {
            Alert.alert("Error", errorData.message, [{ text: "OK" }]);
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: errorData.message
            };
          }
        }
        
        // Parse error response for non-429 errors
        const errorData = await response.json().catch(() => ({}));
        
        // Check for API quota error (all keys exhausted) for non-429 errors
        if (isQuotaExceededError(response, errorData)) {
          showQuotaExceededAlert();
          return { 
            ok: false, 
            data: { content: '' }, 
            status: 429, 
            message: errorData.message || "Oops! You've reached today's token limit. Come back in 24 hours for a fresh refill!"
          };
        }
        
        // Return error with message from backend
        return {
          ok: false,
          data: { content: '' },
          status: response.status,
          message: errorData.message || errorData.error || `Failed to generate ${payload.type} content`
        };
      } catch (error: any) {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
        
        // Handle quota errors
        if (checkResponseForQuotaError(null, error)) {
          showQuotaExceededAlert();
          return {
            ok: false,
            data: { content: '' },
            status: 429,
            message: 'Token limit reached'
          };
        }
        
        // Handle timeout errors
        if (error.name === 'AbortError' || error.message?.includes('timeout') || error.message?.includes('Aborted') || error.message === 'Aborted') {
          if (__DEV__) {
            console.error(`${payload.type} generation timeout`);
          }
          return {
            ok: false,
            data: { content: '' },
            status: 408,
            message: 'Request timed out. Please try again.'
          };
        }
        
        // Handle network errors - return error instead of falling back to mock
        if (__DEV__) {
          console.error(`${payload.type} generation error:`, error.message || error);
        }
        return {
          ok: false,
          data: { content: '' },
          status: 500,
          message: `Network error: ${error.message || 'Unable to connect to server'}`
        };
      }
    }

    // If USE_REAL_AI_BACKEND is false or content type is not supported, return error
    return {
      ok: false,
      data: { content: '' },
      status: 400,
      message: `Content generation for type "${payload.type}" is not supported. Only "blog" and "social" are supported.`
    };
  },
  async generateImages(
    token: string | null,
    payload: { prompt: string; style: string; size?: string; quality?: string; imageUri?: string }
  ) {
    // Use real backend (DALL-E) if enabled
    if (USE_REAL_AI_BACKEND) {
      try {
        // Add timeout (60 seconds for image generation)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 60000);
        
        // If imageUri is provided, convert it to base64
        let imageBase64: string | undefined;
        if (payload.imageUri) {
          try {
            const base64 = await FileSystem.readAsStringAsync(payload.imageUri, {
              encoding: FileSystem.EncodingType.Base64,
            });
            imageBase64 = base64;
          } catch (error) {
            if (__DEV__) {
              console.error('Failed to convert image to base64:', error);
            }
            return {
              ok: false,
              data: { images: [], record: null as any },
              status: 400,
              message: 'Failed to process uploaded image'
            };
          }
        }
        
        const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/image`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            prompt: payload.prompt,
            style: payload.style,
            size: payload.size || '1024x1024',
            quality: payload.quality || 'standard',
            image: imageBase64 // Send base64 image for image-to-image
          }),
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);

        if (!response.ok) {
          // Check if it's a rate limit error (user's daily limit) vs API quota error
          if (response.status === 429) {
            const errorText = await response.text();
            let errorData: any = {};
            try {
              errorData = JSON.parse(errorText);
            } catch (parseError) {
              // If JSON parsing fails, treat as generic quota error
              showQuotaExceededAlert();
              return {
                ok: false,
                data: { images: [], record: null as any },
                status: 429,
                message: 'Quota exceeded'
              };
            }
            
            // If it's a rate limit error, show the specific message from backend
            // Check error field first (case-insensitive), then check message content
            const isRateLimitError = errorData.error?.toLowerCase() === 'rate limit exceeded' || 
                                     errorData.error?.toLowerCase() === 'rate limit' ||
                                     (errorData.message && (
                                       errorData.message.includes("daily limit of 5") ||
                                       errorData.message.includes("You've reached your daily limit")
                                     ));
            
            if (isRateLimitError && errorData.message) {
              Alert.alert(
                "Daily Limit Reached",
                errorData.message,
                [{ text: "OK" }]
              );
              return {
                ok: false,
                data: { images: [], record: null as any },
                status: 429,
                message: errorData.message
              };
            }
            
            // If it's an API quota error (all keys exhausted)
            // Only check for Quota exceeded error type, not message content (to avoid false positives)
            if (errorData.error?.toLowerCase() === 'quota exceeded') {
              showQuotaExceededAlert();
              return {
                ok: false,
                data: { images: [], record: null as any },
                status: 429,
                message: 'Quota exceeded'
              };
            }
            
            // Fallback: if we have a message, show it
            if (errorData.message) {
              Alert.alert("Error", errorData.message, [{ text: "OK" }]);
              return {
                ok: false,
                data: { images: [], record: null as any },
                status: 429,
                message: errorData.message
              };
            }
            
            // If no specific error, treat as quota error
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { images: [], record: null as any },
              status: 429,
              message: 'Quota exceeded'
            };
          } else {
            // Check for API quota error (all keys exhausted) for non-429 errors
            if (checkResponseForQuotaError(response, null)) {
              showQuotaExceededAlert();
              return {
                ok: false,
                data: { images: [], record: null as any },
                status: response.status,
                message: 'Quota exceeded'
              };
            }
          }
          return {
            ok: false,
            data: { images: [], record: null as any },
            status: response.status,
            message: `API error: ${response.status}`
          };
        }

        const data = await response.json();
        
        // Debug: Log the response
        if (__DEV__) {
          console.log('Image API response:', data);
        }
        
        // Handle different response formats
        let imageUrl: string | undefined;
        
        // Debug: Log full response
        if (__DEV__) {
          console.log('Full API response data:', JSON.stringify(data, null, 2));
        }
        
        if (data && typeof data === 'object') {
          if (data.imageUrl && typeof data.imageUrl === 'string') {
            imageUrl = data.imageUrl;
          } else if (data.images && Array.isArray(data.images) && data.images.length > 0) {
            const firstImage = data.images[0];
            if (typeof firstImage === 'string') {
              imageUrl = firstImage;
            } else if (firstImage && typeof firstImage === 'object' && firstImage.url) {
              imageUrl = firstImage.url;
            }
          } else if (data.url && typeof data.url === 'string') {
            imageUrl = data.url;
          }
        } else if (typeof data === 'string') {
          imageUrl = data;
        }
        
        if (!imageUrl || typeof imageUrl !== 'string' || imageUrl.trim() === '') {
          if (__DEV__) {
            console.error('No valid imageUrl found in response. Data:', data);
          }
          return {
            ok: false,
            data: { images: [], record: null as any },
            status: response.status,
            message: 'No valid image URL in response'
          };
        }
        
        const record: ToolHistoryItem = {
          id: `img-${Date.now()}`,
          tool: 'Image Generator',
          input: { prompt: payload.prompt, style: payload.style },
          output: { imageUrl },
          timestamp: data.timestamp || new Date().toISOString()
        };

        return {
          ok: true,
          data: { images: [imageUrl], record },
          status: response.status
        };
      } catch (error: any) {
        if (__DEV__) {
          console.error('Image generation error:', error.message || error);
        }
        
        // Handle network errors
        if (error.message?.includes('Network request failed') || error.message?.includes('Failed to fetch')) {
          return {
            ok: false,
            data: { images: [], record: null as any },
            status: 500,
            message: 'Network request failed. Please check your connection and try again.'
          };
        }
        
        // Don't show alerts here - they're already shown in the response handling above
        // Just return the error response
        if (error.message?.includes('daily limit') || error.message?.includes('Daily Limit')) {
          // Rate limit error - alert already shown
          return {
            ok: false,
            data: { images: [], record: null as any },
            status: 429,
            message: error.message
          };
        }
        // Check for quota errors (only if alert wasn't already shown)
        if (checkResponseForQuotaError(null, error) && !error.message?.includes('Quota exceeded')) {
          showQuotaExceededAlert();
          return {
            ok: false,
            data: { images: [], record: null as any },
            status: 429,
            message: 'Token limit reached'
          };
        }
        // Handle timeout errors
        if (error.name === 'AbortError' || error.message?.includes('timeout') || error.message?.includes('Aborted') || error.message === 'Aborted') {
          return {
            ok: false,
            data: { images: [], record: null as any },
            status: 408,
            message: 'Request timed out. Please check your connection and try again.'
          };
        }
        // Return error instead of falling back to mock
        return {
          ok: false,
          data: { images: [], record: null as any },
          status: 500,
          message: error.message || 'Failed to generate image'
        };
      }
    }
    
    // If USE_REAL_AI_BACKEND is false, return error (backend is required)
    return {
      ok: false,
      data: { images: [], record: null as any },
      status: 503,
      message: 'AI backend is not available. Please enable USE_REAL_AI_BACKEND.'
    };
  },
  
  // New: Blog generation (Creator)
  async generateBlog(token: string | null, payload: { topic: string; tone?: string; length?: string; style?: string }) {
    if (USE_REAL_AI_BACKEND) {
      try {
        // Add timeout (60 seconds - matches backend timeout)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 60000);
        
        const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/blog`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        if (response.ok) {
          const data = await response.json();
          return { ok: true, data: { content: data.content }, status: response.status };
        }
        
        // Handle rate limit errors (user's daily limit)
        if (response.status === 429) {
          const errorText = await response.text();
          let errorData: any = {};
          try {
            errorData = JSON.parse(errorText);
          } catch (parseError) {
            // If JSON parsing fails, treat as generic quota error
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // If it's a rate limit error, show the specific message from backend
          // Check error field first (case-insensitive), then check message content
          const isRateLimitError = errorData.error?.toLowerCase() === 'rate limit exceeded' || 
                                   errorData.error?.toLowerCase() === 'rate limit' ||
                                   (errorData.message && (
                                     errorData.message.includes("daily limit of 5") ||
                                     errorData.message.includes("You've reached your daily limit")
                                   ));
          
          if (isRateLimitError && errorData.message) {
            Alert.alert(
              "Daily Limit Reached",
              errorData.message,
              [{ text: "OK" }]
            );
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: errorData.message
            };
          }
          
          // If it's an API quota error (all keys exhausted)
          // Only check for Quota exceeded error type, not message content (to avoid false positives)
          if (errorData.error?.toLowerCase() === 'quota exceeded') {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // Fallback: if we have a message, show it
          if (errorData.message) {
            Alert.alert("Error", errorData.message, [{ text: "OK" }]);
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: errorData.message
            };
          }
        }
        
        // For non-429 errors, read the response body to get error message
        let errorMessage = 'Failed to generate blog content';
        let errorData: any = {};
        try {
          const errorText = await response.text();
          try {
            errorData = JSON.parse(errorText);
            errorMessage = errorData.message || errorData.error || errorMessage;
          } catch {
            errorMessage = errorText || response.statusText || errorMessage;
          }
        } catch {
          errorMessage = response.statusText || errorMessage;
        }
        
        // Check for API quota error (all keys exhausted) for non-429 errors
        if (isQuotaExceededError(response, errorData)) {
          showQuotaExceededAlert();
          return {
            ok: false,
            data: { content: '' },
            status: 429,
            message: 'Token limit reached'
          };
        }
        
        return {
          ok: false,
          data: { content: '' },
          status: response.status,
          message: errorMessage
        };
      } catch (error: any) {
        if (__DEV__) {
          console.error('Blog generation error:', error);
        }
        
        // Handle network errors
        if (error.message?.includes('Network request failed') || error.message?.includes('Failed to fetch')) {
          return {
            ok: false,
            data: { content: '' },
            status: 500,
            message: 'Network request failed. Please check your connection and try again.'
          };
        }
        
        if (checkResponseForQuotaError(null, error)) {
          showQuotaExceededAlert();
          return {
            ok: false,
            data: { content: '' },
            status: 429,
            message: 'Token limit reached'
          };
        }
        if (error.name === 'AbortError' || error.message?.includes('timeout') || error.message?.includes('Aborted') || error.message === 'Aborted') {
          return { ok: false, data: { content: '' }, status: 408, message: 'Request timed out' };
        }
        
        return {
          ok: false,
          data: { content: '' },
          status: 500,
          message: error.message || 'Failed to generate blog content'
        };
      }
    }
    return { ok: false, data: { content: '' }, status: 500 };
  },
  
  // New: Social media content (Creator)
  async generateSocial(token: string | null, payload: { topic: string; platform?: string; tone?: string; hashtags?: boolean }) {
    if (USE_REAL_AI_BACKEND) {
      try {
        // Add timeout (60 seconds - matches backend timeout)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 60000);
        
        const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/social`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        if (response.ok) {
          const data = await response.json();
          return { ok: true, data: { content: data.content }, status: response.status };
        }
        
        // Handle rate limit errors (user's daily limit)
        if (response.status === 429) {
          const errorText = await response.text();
          let errorData: any = {};
          try {
            errorData = JSON.parse(errorText);
          } catch (parseError) {
            // If JSON parsing fails, treat as generic quota error
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // If it's a rate limit error, show the specific message from backend
          // Check error field first (case-insensitive), then check message content
          const isRateLimitError = errorData.error?.toLowerCase() === 'rate limit exceeded' || 
                                   errorData.error?.toLowerCase() === 'rate limit' ||
                                   (errorData.message && (
                                     errorData.message.includes("daily limit of 5") ||
                                     errorData.message.includes("You've reached your daily limit")
                                   ));
          
          if (isRateLimitError && errorData.message) {
            Alert.alert(
              "Daily Limit Reached",
              errorData.message,
              [{ text: "OK" }]
            );
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: errorData.message
            };
          }
          
          // If it's an API quota error (all keys exhausted)
          // Only check for Quota exceeded error type, not message content (to avoid false positives)
          if (errorData.error?.toLowerCase() === 'quota exceeded') {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // Fallback: if we have a message, show it
          if (errorData.message) {
            Alert.alert("Error", errorData.message, [{ text: "OK" }]);
            return {
              ok: false,
              data: { content: '' },
              status: 429,
              message: errorData.message
            };
          }
        }
        
        // For non-429 errors, read the response body to get error message
        let errorMessage = 'Failed to generate social content';
        let errorData: any = {};
        try {
          const errorText = await response.text();
          try {
            errorData = JSON.parse(errorText);
            errorMessage = errorData.message || errorData.error || errorMessage;
          } catch {
            errorMessage = errorText || response.statusText || errorMessage;
          }
        } catch {
          errorMessage = response.statusText || errorMessage;
        }
        
        // Check for API quota error (all keys exhausted) for non-429 errors
        if (isQuotaExceededError(response, errorData)) {
          showQuotaExceededAlert();
          return {
            ok: false,
            data: { content: '' },
            status: 429,
            message: 'Token limit reached'
          };
        }
        
        return {
          ok: false,
          data: { content: '' },
          status: response.status,
          message: errorMessage
        };
      } catch (error: any) {
        if (__DEV__) {
          console.error('Social content generation error:', error);
        }
        
        // Handle network errors
        if (error.message?.includes('Network request failed') || error.message?.includes('Failed to fetch')) {
          return {
            ok: false,
            data: { content: '' },
            status: 500,
            message: 'Network request failed. Please check your connection and try again.'
          };
        }
        
        if (checkResponseForQuotaError(null, error)) {
          showQuotaExceededAlert();
          return {
            ok: false,
            data: { content: '' },
            status: 429,
            message: 'Token limit reached'
          };
        }
        if (error.name === 'AbortError' || error.message?.includes('timeout') || error.message?.includes('Aborted') || error.message === 'Aborted') {
          return { ok: false, data: { content: '' }, status: 408, message: 'Request timed out' };
        }
        
        return {
          ok: false,
          data: { content: '' },
          status: 500,
          message: error.message || 'Failed to generate social content'
        };
      }
    }
    return { ok: false, data: { content: '' }, status: 500 };
  },
  
  // New: Prompt generation (Creator)
  async generatePrompt(token: string | null, payload: { purpose: string; context?: string; style?: string }) {
    if (USE_REAL_AI_BACKEND) {
      try {
        // Add timeout (45 seconds)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000);
        
        const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/prompt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        if (response.ok) {
          const data = await response.json();
          return { ok: true, data: { prompt: data.prompt }, status: response.status };
        }
        
        // Handle rate limit errors (user's daily limit)
        if (response.status === 429) {
          const errorText = await response.text();
          let errorData: any = {};
          try {
            errorData = JSON.parse(errorText);
          } catch (parseError) {
            // If JSON parsing fails, treat as generic quota error
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { prompt: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // If it's a rate limit error, show the specific message from backend
          // Check error field first (case-insensitive), then check message content
          const isRateLimitError = errorData.error?.toLowerCase() === 'rate limit exceeded' || 
                                   errorData.error?.toLowerCase() === 'rate limit' ||
                                   (errorData.message && (
                                     errorData.message.includes("daily limit of 5") ||
                                     errorData.message.includes("You've reached your daily limit")
                                   ));
          
          if (isRateLimitError && errorData.message) {
            Alert.alert(
              "Daily Limit Reached",
              errorData.message,
              [{ text: "OK" }]
            );
            return {
              ok: false,
              data: { prompt: '' },
              status: 429,
              message: errorData.message
            };
          }
          
          // If it's an API quota error (all keys exhausted)
          // Only check for Quota exceeded error type, not message content (to avoid false positives)
          if (errorData.error?.toLowerCase() === 'quota exceeded') {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { prompt: '' },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // Fallback: if we have a message, show it
          if (errorData.message) {
            Alert.alert("Error", errorData.message, [{ text: "OK" }]);
            return {
              ok: false,
              data: { prompt: '' },
              status: 429,
              message: errorData.message
            };
          }
        }
        
        // Parse error response for non-429 errors
        const errorData = await response.json().catch(() => ({}));
        
        // Check for API quota error (all keys exhausted) for non-429 errors
        if (isQuotaExceededError(response, errorData)) {
          showQuotaExceededAlert();
          return { 
            ok: false, 
            data: { prompt: '' }, 
            status: 429, 
            message: errorData.message || "Oops! You've reached today's token limit. Come back in 24 hours for a fresh refill!"
          };
        }
        
        // Return error with message from backend
        return {
          ok: false,
          data: { prompt: '' },
          status: response.status,
          message: errorData.message || errorData.error || 'Failed to generate prompt'
        };
      } catch (error: any) {
        if (__DEV__) {
          console.error('Prompt generation error:', error);
        }
        
        // Handle network errors
        if (error.message?.includes('Network request failed') || error.message?.includes('Failed to fetch')) {
          return {
            ok: false,
            data: { prompt: '' },
            status: 500,
            message: 'Network request failed. Please check your connection and try again.'
          };
        }
        if (checkResponseForQuotaError(null, error)) {
          showQuotaExceededAlert();
          return { ok: false, data: { prompt: '' }, status: 429, message: 'Token limit reached' };
        }
        if (error.name === 'AbortError' || error.message?.includes('timeout') || error.message?.includes('Aborted') || error.message === 'Aborted') {
          return { ok: false, data: { prompt: '' }, status: 408, message: 'Request timed out' };
        }
        
        return {
          ok: false,
          data: { prompt: '' },
          status: 500,
          message: error.message || 'Failed to generate prompt'
        };
      }
    }
    return { ok: false, data: { prompt: '' }, status: 500 };
  },
  async automationSuggestions(token: string | null, businessArea: string) {
    try {
      const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/automation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ businessArea })
      });

      if (!response.ok) {
        // Handle rate limit errors (user's daily limit)
        if (response.status === 429) {
          const errorText = await response.text();
          let errorData: any = {};
          try {
            errorData = JSON.parse(errorText);
          } catch (parseError) {
            // If JSON parsing fails, treat as generic quota error
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { suggestions: [] },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // If it's a rate limit error, show the specific message from backend
          // Check error field first (case-insensitive), then check message content
          const isRateLimitError = errorData.error?.toLowerCase() === 'rate limit exceeded' || 
                                   errorData.error?.toLowerCase() === 'rate limit' ||
                                   (errorData.message && (
                                     errorData.message.includes("daily limit of 5") ||
                                     errorData.message.includes("You've reached your daily limit")
                                   ));
          
          if (isRateLimitError && errorData.message) {
            Alert.alert(
              "Daily Limit Reached",
              errorData.message,
              [{ text: "OK" }]
            );
            return {
              ok: false,
              data: { suggestions: [] },
              status: 429,
              message: errorData.message
            };
          }
          
          // If it's an API quota error (all keys exhausted)
          // Only check for Quota exceeded error type, not message content (to avoid false positives)
          if (errorData.error?.toLowerCase() === 'quota exceeded') {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { suggestions: [] },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // Fallback: if we have a message, show it
          if (errorData.message) {
            Alert.alert("Error", errorData.message, [{ text: "OK" }]);
            return {
              ok: false,
              data: { suggestions: [] },
              status: 429,
              message: errorData.message
            };
          }
        }
        
        // Parse error response for non-429 errors
        const errorData = await response.json().catch(() => ({}));
        
        // Check for API quota error (all keys exhausted) for non-429 errors
        if (isQuotaExceededError(response, errorData)) {
          showQuotaExceededAlert();
          return { 
            ok: false, 
            data: { suggestions: [] }, 
            status: 429, 
            message: errorData.message || "Oops! You've reached today's token limit. Come back in 24 hours for a fresh refill!"
          };
        }
        
        return {
          ok: false,
          data: { suggestions: [] },
          status: response.status,
          message: errorData.message || errorData.error || 'Failed to fetch automation suggestions'
        };
      }

      const data = await response.json();
      return {
        ok: true,
        data: { suggestions: data.suggestions || [] },
        status: response.status
      };
    } catch (error: any) {
      if (__DEV__) {
        console.error('Automation suggestions error:', error);
      }
      
      if (checkResponseForQuotaError(null, error)) {
        showQuotaExceededAlert();
        return {
          ok: false,
          data: { suggestions: [] },
          status: 429,
          message: 'Token limit reached'
        };
      }
      
      return {
        ok: false,
        data: { suggestions: [] },
        status: 500,
        message: error.message || 'Failed to fetch automation suggestions'
      };
    }
  },
  async generateAutomationPlaybook(token: string | null, payload: { command: string }) {
    try {
      const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/automation/command-center`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        // Handle rate limit errors (user's daily limit)
        if (response.status === 429) {
          const errorText = await response.text();
          let errorData: any = {};
          try {
            errorData = JSON.parse(errorText);
          } catch (parseError) {
            // If JSON parsing fails, treat as generic quota error
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { playbook: null as any, record: null as any },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // If it's a rate limit error, show the specific message from backend
          // Check error field first (case-insensitive), then check message content
          const isRateLimitError = errorData.error?.toLowerCase() === 'rate limit exceeded' || 
                                   errorData.error?.toLowerCase() === 'rate limit' ||
                                   (errorData.message && (
                                     errorData.message.includes("daily limit of 5") ||
                                     errorData.message.includes("You've reached your daily limit")
                                   ));
          
          if (isRateLimitError && errorData.message) {
            Alert.alert(
              "Daily Limit Reached",
              errorData.message,
              [{ text: "OK" }]
            );
            return {
              ok: false,
              data: { playbook: null as any, record: null as any },
              status: 429,
              message: errorData.message
            };
          }
          
          // If it's an API quota error (all keys exhausted)
          // Only check for Quota exceeded error type, not message content (to avoid false positives)
          if (errorData.error?.toLowerCase() === 'quota exceeded') {
            showQuotaExceededAlert();
            return {
              ok: false,
              data: { playbook: null as any, record: null as any },
              status: 429,
              message: 'Quota exceeded'
            };
          }
          
          // Fallback: if we have a message, show it
          if (errorData.message) {
            Alert.alert("Error", errorData.message, [{ text: "OK" }]);
            return {
              ok: false,
              data: { playbook: null as any, record: null as any },
              status: 429,
              message: errorData.message
            };
          }
        }
        
        // Parse error response for non-429 errors
        const errorData = await response.json().catch(() => ({}));
        
        // Check for API quota error (all keys exhausted) for non-429 errors
        if (isQuotaExceededError(response, errorData)) {
          showQuotaExceededAlert();
          return { 
            ok: false, 
            data: { playbook: null as any, record: null as any }, 
            status: 429, 
            message: errorData.message || "Oops! You've reached today's token limit. Come back in 24 hours for a fresh refill!"
          };
        }
        
        return {
          ok: false,
          data: { playbook: null as any, record: null as any },
          status: response.status,
          message: errorData.message || errorData.error || 'Failed to generate automation playbook'
        };
      }

      const data = await response.json();
      return {
        ok: true,
        data: { 
          playbook: data.playbook || null,
          record: data.record || null
        },
        status: response.status
      };
    } catch (error: any) {
      if (__DEV__) {
        console.error('Automation playbook error:', error);
      }
      
      if (checkResponseForQuotaError(null, error)) {
        showQuotaExceededAlert();
        return {
          ok: false,
          data: { playbook: null as any, record: null as any },
          status: 429,
          message: 'Token limit reached'
        };
      }
      
      return {
        ok: false,
        data: { playbook: null as any, record: null as any },
        status: 500,
        message: error.message || 'Failed to generate automation playbook'
      };
    }
  },
  async domainCheck(token: string | null, domain: string) {
    try {
      const backendResponse = await callToolsBackend<{ status: string; domain: string; timestamp: string }>(
        "/api/tools/domain-check",
        "POST",
        { domain },
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "Domain Check",
        input: { domain: backendResponse.domain },
        output: { status: backendResponse.status },
        summary: `Domain Check · ${backendResponse.domain} is ${backendResponse.status}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined // Will be set by frontend if needed
      };
      
      return {
        ok: true,
        data: { status: backendResponse.status, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { status: '', record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Failed to check domain'
      };
    }
  },
  async whoisLookup(token: string | null, domain: string) {
    try {
      const backendResponse = await callToolsBackend<{ domain: string; whois: Record<string, unknown>; raw: string; timestamp: string }>(
        "/api/tools/whois-lookup",
        "POST",
        { domain },
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "WHOIS Lookup",
        input: { domain: backendResponse.domain },
        output: { domain: backendResponse.domain, whois: backendResponse.whois },
        summary: `WHOIS Lookup · ${backendResponse.domain}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: {
          domain: backendResponse.domain,
          whois: backendResponse.whois,
          raw: backendResponse.raw,
          record
        },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { domain: '', whois: {}, raw: '', record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Unable to perform WHOIS lookup'
      };
    }
  },
  async createQrCode(token: string | null, payload: { url: string; label?: string }) {
    try {
      const backendResponse = await callToolsBackend<{ qrData: { svgValue: string; label: string }; svg: string; timestamp: string }>(
        "/api/tools/qr",
        "POST",
        payload,
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "QR Code",
        input: { url: payload.url, label: payload.label || "" },
        output: backendResponse.qrData,
        summary: `QR Code · ${payload.url}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { qrData: { ...backendResponse.qrData, svg: backendResponse.svg }, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { qrData: {} as Record<string, unknown>, record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Unable to generate QR code'
      };
    }
  },
  async seoPreview(token: string | null, payload: { title: string; description: string; url: string }) {
    try {
      const backendResponse = await callToolsBackend<{ preview: Record<string, unknown>; timestamp: string }>(
        "/api/tools/seo-preview",
        "POST",
        payload,
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "SEO Preview",
        input: { title: payload.title, url: payload.url },
        output: backendResponse.preview,
        summary: `SEO Preview · ${payload.title.slice(0, 50)}${payload.title.length > 50 ? "..." : ""}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { preview: backendResponse.preview, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { preview: {} as Record<string, unknown>, record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Unable to generate preview'
      };
    }
  },
  async businessNames(token: string | null, keywords: string) {
    try {
      const backendResponse = await callToolsBackend<{ names: Array<{ name: string; availability: string; domain: string }>; timestamp: string }>(
        "/api/tools/business-names",
        "POST",
        { keywords },
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "Business Name Generator",
        input: { keywords },
        output: { names: backendResponse.names },
        summary: `Business Name Generator · ${keywords}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { names: backendResponse.names, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { names: [], record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Unable to generate business names'
      };
    }
  },
  async colorPalette(token: string | null, baseColor: string) {
    try {
      const backendResponse = await callToolsBackend<{ palette: Array<{ hex: string; type: string }>; timestamp: string }>(
        "/api/tools/color-palette",
        "POST",
        { baseColor },
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "Smart Color Mixer",
        input: { baseColor },
        output: { palette: backendResponse.palette },
        summary: `Smart Color Mixer · ${baseColor}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { palette: backendResponse.palette, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { palette: [], record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Unable to generate color palette'
      };
    }
  },
  async shortenUrl(token: string | null, payload: { url: string; customSlug?: string }) {
    try {
      const backendResponse = await callToolsBackend<{ shortUrl: string; originalUrl: string; slug: string; timestamp: string }>(
        "/api/tools/shorten-url",
        "POST",
        payload,
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "URL Shortener",
        input: { url: payload.url, customSlug: payload.customSlug || "" },
        output: { shortUrl: backendResponse.shortUrl },
        summary: `URL Shortener · ${payload.url}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { result: { shortUrl: backendResponse.shortUrl, qrCode: backendResponse.shortUrl }, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { result: { shortUrl: '', qrCode: '' }, record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Failed to shorten URL'
      };
    }
  },
  async generateUtmUrl(token: string | null, payload: { url: string; source: string; medium: string; campaign: string; term?: string; content?: string }) {
    try {
      const backendResponse = await callToolsBackend<{ url: string; timestamp: string }>(
        "/api/tools/utm-generator",
        "POST",
        payload,
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "UTM Parameter Generator",
        input: { url: payload.url, source: payload.source, medium: payload.medium, campaign: payload.campaign, term: payload.term || "", content: payload.content || "" },
        output: { url: backendResponse.url },
        summary: `UTM Generator · ${payload.campaign}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { url: backendResponse.url, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { url: '', record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Unable to generate UTM URL'
      };
    }
  },
  async speedTest(token: string | null, payload: { url: string }) {
    try {
      const backendResponse = await callToolsBackend<{ metrics: Record<string, number | string>; timestamp: string }>(
        "/api/tools/speed-test",
        "POST",
        payload,
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "Speed Test",
        input: { url: payload.url },
        output: backendResponse.metrics,
        summary: `Speed Test · ${payload.url}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { metrics: backendResponse.metrics, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { metrics: {} as Record<string, number | string>, record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Unable to run speed test'
      };
    }
  },
  async ipLookup(token: string | null, ip: string) {
    try {
      const backendResponse = await callToolsBackend<{ 
        ip: string; 
        location: string; 
        isp: string; 
        country: string; 
        city?: string;
        region?: string;
        countryCode?: string;
        timezone?: string;
        latitude?: number;
        longitude?: number;
        timestamp: string;
      }>(
        "/api/tools/ip-lookup",
        "POST",
        { ip },
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "IP Address Lookup",
        input: { ip: backendResponse.ip },
        output: {
          ip: backendResponse.ip,
          location: backendResponse.location,
          isp: backendResponse.isp,
          country: backendResponse.country,
          city: backendResponse.city
        },
        summary: `IP Lookup · ${backendResponse.ip} (${backendResponse.location})`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: {
          ip: backendResponse.ip,
          location: backendResponse.location,
          isp: backendResponse.isp,
          country: backendResponse.country,
          city: backendResponse.city,
          record
        },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {
          ip: '',
          location: '',
          isp: '',
          country: '',
          record: {} as ToolHistoryItem
        },
        status: 500,
        message: error.message || 'Unable to lookup IP address'
      };
    }
  },
  async resizeImage(token: string | null, payload: { imageUri: string; width?: number; height?: number; maintainAspectRatio: boolean; quality: number }) {
    try {
      // Extract filename from URI or use default
      const uriParts = payload.imageUri.split('/');
      const fileName = uriParts[uriParts.length - 1] || `image-${Date.now()}.jpg`;
      
      // Upload file with form data
      const backendResponse = await uploadFileToToolsBackend<{ 
        uri: string; 
        size: number; 
        originalSize: number;
        compressionRatio?: string;
        dimensions?: any;
        timestamp: string;
      }>(
        "/api/tools/resize-image",
        payload.imageUri,
        fileName,
        {
          width: payload.width || '',
          height: payload.height || '',
          maintainAspectRatio: payload.maintainAspectRatio,
          quality: payload.quality,
        },
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "Image Optimizer",
        input: {
          imageUri: payload.imageUri,
          width: payload.width?.toString() || "auto",
          height: payload.height?.toString() || "auto",
          maintainAspectRatio: payload.maintainAspectRatio.toString(),
          quality: payload.quality.toString(),
        },
        output: {
          uri: backendResponse.uri,
          size: backendResponse.size,
          originalSize: backendResponse.originalSize,
        },
        summary: `Image Resize · ${payload.width || "auto"}x${payload.height || "auto"}`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: {
          uri: backendResponse.uri,
          size: backendResponse.size,
          originalSize: backendResponse.originalSize,
          record
        },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { uri: '', size: 0, originalSize: 0, record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Failed to resize image'
      };
    }
  },
  async generateFavicon(token: string | null, payload: { imageUri: string }) {
    try {
      // Extract filename from URI or use default
      const uriParts = payload.imageUri.split('/');
      const fileName = uriParts[uriParts.length - 1] || `favicon-${Date.now()}.png`;
      
      // Upload file
      const backendResponse = await uploadFileToToolsBackend<{ 
        favicons: Array<{ size: string; uri: string; format: string; fileName?: string }>;
        timestamp: string;
      }>(
        "/api/tools/generate-favicon",
        payload.imageUri,
        fileName,
        {},
        token
      );
      
      // Create tool history record
      const record: ToolHistoryItem = {
        id: uuid(),
        tool: "Favicon Generator",
        input: { imageUri: payload.imageUri },
        output: { favicons: backendResponse.favicons },
        summary: `Favicon Generator · ${backendResponse.favicons.length} sizes`,
        timestamp: backendResponse.timestamp || new Date().toISOString(),
        userId: token ? undefined : undefined
      };
      
      return {
        ok: true,
        data: { favicons: backendResponse.favicons, record },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { favicons: [], record: {} as ToolHistoryItem },
        status: 500,
        message: error.message || 'Failed to generate favicon'
      };
    }
  },
  async fetchToolHistory(
    token: string | null,
    params: { userId?: string | null; limit?: number; source?: string; includeGuests?: boolean } = {}
  ) {
    const searchParams = new URLSearchParams();
    if (params.userId) {
      searchParams.append("userId", params.userId);
    }
    if (params.limit) {
      searchParams.append("limit", String(params.limit));
    }
    if (params.source) {
      searchParams.append("source", params.source);
    }
    if (params.includeGuests) {
      searchParams.append("includeGuests", "true");
    }

    try {
      const backendResponse = await callToolsBackend<{ history: ToolHistoryItem[] }>(
        `/api/tools/history${searchParams.toString() ? `?${searchParams.toString()}` : ""}`,
        "GET",
        undefined,
        token
      );
      return {
        ok: true,
        data: { history: backendResponse.history },
        status: 200
      };
    } catch (error) {
      if (__DEV__) {
        console.warn("Failed to fetch tool history from backend", error);
      }
      // Return empty history if backend fails - local storage will be used as fallback
      return {
        ok: false,
        data: { history: [] },
        status: 500,
        message: "Failed to fetch tool history from server"
      };
    }
  },

  async saveToolHistoryEntry(token: string | null, entry: ToolHistoryItem) {
    try {
      await callToolsBackend(
        "/api/tools/history",
        "POST",
        entry,
        token
      );
      return { ok: true };
    } catch (error) {
      if (__DEV__) {
        console.warn("Failed to persist tool history entry to backend", error);
      }
      return { ok: false };
    }
  },
  async fetchProjects(token: string | null) {
    try {
      const response = await callAuthBackend<{ projects: Project[]; invoices: Invoice[] }>("/api/projects", "GET", undefined, token ?? null);
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { projects: [], invoices: [] },
        status: error.status || 500,
        message: error.message || 'Failed to fetch projects'
      };
    }
  },
  async fetchNotifications(token: string | null) {
    try {
      const response = await callAuthBackend<{ notifications: Activity[] }>("/api/notifications", "GET", undefined, token ?? null);
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { notifications: [] },
        status: error.status || 500,
        message: error.message || 'Failed to fetch notifications'
      };
    }
  },
  async markNotificationsRead(ids: string[], token: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; updated: number }>(
        "/api/notifications/mark-read",
        "POST",
        { ids },
        token ?? null
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false, updated: 0 },
        status: error.status || 500,
        message: error.message || 'Failed to mark notifications as read'
      };
    }
  },
  async createActivity(token: string | null, activity: Activity) {
    try {
      await callAuthBackend(
        "/api/activities",
        "POST",
        activity,
        token ?? null
      );
      return { ok: true };
    } catch (error: any) {
      if (__DEV__) {
        console.warn("Failed to sync activity to backend", error);
      }
      return { ok: false, message: error.message || 'Failed to sync activity' };
    }
  },
  async fetchProjectHistory(token: string | null, params: { limit?: number } = {}) {
    try {
      const searchParams = new URLSearchParams();
      if (params.limit) {
        searchParams.append("limit", String(params.limit));
      }
      
      const response = await callAuthBackend<{ history: ProjectHistoryItem[] }>(
        `/api/projects/history${searchParams.toString() ? `?${searchParams.toString()}` : ""}`,
        "GET",
        undefined,
        token ?? null
      );
      return {
        ok: true,
        data: { history: response.history || [] },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { history: [] },
        status: error.status || 500,
        message: error.message || 'Failed to fetch project history'
      };
    }
  },
  async saveProjectHistoryEntry(token: string | null, entry: ProjectHistoryItem) {
    try {
      if (__DEV__) {
        console.log("[saveProjectHistoryEntry] Saving entry:", {
          id: entry.id,
          action: entry.action,
          userId: entry.userId,
          projectId: entry.projectId
        });
      }
      await callAuthBackend(
        "/api/projects/history",
        "POST",
        entry,
        token ?? null
      );
      if (__DEV__) {
        console.log("[saveProjectHistoryEntry] Successfully saved:", entry.id);
      }
      return { ok: true };
    } catch (error: any) {
      if (__DEV__) {
        console.warn("Failed to persist project history entry to backend", error);
      }
      return { ok: false, error: error.message };
    }
  },
  async fetchChatHistory(token: string | null, params: { limit?: number; reset?: boolean } = {}) {
    try {
      const searchParams = new URLSearchParams();
      if (params.limit) {
        searchParams.append("limit", String(params.limit));
      }
      if (params.reset) {
        searchParams.append("reset", "true");
      }
      
      // Use AI_STUDIO_BACKEND_URL (port 3002) instead of MAIN_BACKEND_URL (port 3000)
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
      };
      
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      
      const response = await fetch(
        `${AI_STUDIO_BACKEND_URL}/api/ai/chat/history${searchParams.toString() ? `?${searchParams.toString()}` : ""}`,
        {
          method: 'GET',
          headers
        }
      );
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const data = await response.json() as { messages: AIChatMessage[] };
      return {
        ok: true,
        data: { messages: data.messages || [] },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { messages: [] },
        status: error.status || 500,
        message: error.message || 'Failed to fetch chat history'
      };
    }
  },
  async saveChatMessage(token: string | null, message: AIChatMessage) {
    try {
      // Use AI_STUDIO_BACKEND_URL (port 3002) instead of MAIN_BACKEND_URL (port 3000)
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
      };
      
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      
      const response = await fetch(`${AI_STUDIO_BACKEND_URL}/api/ai/chat/message`, {
        method: 'POST',
        headers,
        body: JSON.stringify(message)
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      return { ok: true };
    } catch (error) {
      if (__DEV__) {
        console.warn("Failed to persist chat message to backend", error);
      }
      return { ok: false };
    }
  },
  async fetchAllUsers(token: string | null) {
    try {
      const response = await callAuthBackend<{ users: User[] }>("/api/admin/users", "GET", undefined, token ?? null);
      // Ensure response has users array
      if (!response || !response.users || !Array.isArray(response.users)) {
        if (__DEV__) {
          console.error("API: Invalid response structure from /api/admin/users:", response);
        }
        return {
          ok: false,
          data: { users: [] },
          status: 500,
          message: 'Invalid response format from server'
        };
      }
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      // Silent fail for network errors (handled by AdminScreen throttling)
      if (__DEV__ && error?.status && error.status !== 500) {
        console.warn("⚠️ API: fetchAllUsers failed:", error.message || "Network error");
      }
      return {
        ok: false,
        data: { users: [] },
        status: error.status || 500,
        message: error.message || 'Failed to fetch users'
      };
    }
  },
  async convertFile(token: string | null, file: File | { uri: string; name: string; type: string }, format: string, converterServiceUrl?: string) {
    // Helper function to send base64 file
    const sendBase64File = async (converterServiceUrl: string, fileBase64: string, fileName: string, fileType: string, format: string) => {
      if (__DEV__) {
        console.log('Starting file conversion:', {
          fileName: fileName,
          format: format,
          url: `${converterServiceUrl}/api/convert`,
          fileSize: fileBase64.length
        });
      }
      
      // First, test connectivity with a health check
      try {
        if (__DEV__) {
          console.log('Testing server connectivity...');
        }
        const healthController = new AbortController();
        const healthTimeout = setTimeout(() => healthController.abort(), 5000); // 5 second timeout
        
        const healthResponse = await fetch(`${converterServiceUrl}/api/health`, {
          method: 'GET',
          signal: healthController.signal
        });
        
        clearTimeout(healthTimeout);
        
        if (!healthResponse.ok) {
          throw new Error(`Server health check failed: ${healthResponse.status}`);
        }
        if (__DEV__) {
          console.log('Server is reachable, proceeding with conversion...');
        }
      } catch (healthError: any) {
        if (__DEV__) {
          console.error('Server connectivity test failed:', healthError);
        }
        if (healthError.name === 'AbortError') {
          throw new Error(`Cannot reach conversion server at ${converterServiceUrl}. The server did not respond within 5 seconds. Please check your network connection.`);
        }
        throw new Error(`Cannot reach conversion server at ${converterServiceUrl}. Please check your network connection and ensure the server is accessible.`);
      }
      
      // Create AbortController for timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        if (__DEV__) {
          console.warn('Conversion timeout - aborting request');
        }
        controller.abort();
      }, 180000); // 3 minutes timeout
      
      try {
        const startTime = Date.now();
        if (__DEV__) {
          console.log('Sending conversion request...');
        }
        const response = await fetch(`${converterServiceUrl}/api/convert`, {
          method: 'POST',
          body: JSON.stringify({
            file: fileBase64,
            fileName: fileName,
            fileType: fileType,
            format: format
          }),
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json'
          }
        });
        
        clearTimeout(timeoutId);
        const duration = Date.now() - startTime;
        if (__DEV__) {
          console.log(`Conversion response received in ${duration}ms, status: ${response.status}`);
        }
        
        if (!response.ok) {
          const errorText = await response.text();
          if (__DEV__) {
            console.error('Conversion failed:', errorText);
          }
          let error;
          try {
            error = JSON.parse(errorText);
          } catch {
            error = { error: errorText || 'Conversion failed' };
          }
          throw new Error(error.error || `Conversion failed: ${response.status} ${response.statusText}`);
        }
        
        const result = await response.json();
        if (__DEV__) {
          console.log('Conversion successful:', result.filename);
        }
        return result;
      } catch (error: any) {
        clearTimeout(timeoutId);
        if (__DEV__) {
          console.error('Conversion error:', error);
        }
        if (error.name === 'AbortError' || error.message?.includes('aborted') || error.message?.includes('Aborted') || error.message?.includes('timeout') || error.message === 'Aborted') {
          throw new Error('Conversion timed out after 3 minutes. The file may be too large or complex, or the server may be unreachable.');
        }
        if (error.message) {
          throw error;
        }
        throw new Error(`Network error: ${error.message || 'Unable to connect to conversion service'}`);
      }
    };

    // If converterServiceUrl is provided, use real backend
    if (converterServiceUrl) {
      let fileBase64: string;
      let fileName: string;
      let fileType: string;
      
      // Handle File object (web) or URI (native)
      if (file instanceof File) {
        // Web: read File as base64
        fileName = file.name;
        fileType = file.type || 'application/octet-stream';
        if (__DEV__) {
          console.log('Reading File object for web:', fileName, file.size, 'bytes');
        }
        
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const result = reader.result as string;
              // Remove data URL prefix if present
              fileBase64 = result.includes(',') ? result.split(',')[1] : result;
              
              // Send as JSON
              const response = await sendBase64File(converterServiceUrl, fileBase64, fileName, fileType, format);
              resolve(response);
            } catch (error) {
              reject(error);
            }
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      } else {
        // Native: read file from URI as base64
        fileName = file.name;
        fileType = file.type || 'application/octet-stream';
        if (__DEV__) {
          console.log('Reading file from URI for native:', file.uri.substring(0, 50) + '...');
        }
        
        try {
          // Use 'base64' as string instead of EncodingType enum
          fileBase64 = await FileSystem.readAsStringAsync(file.uri, {
            encoding: 'base64'
          });
          if (__DEV__) {
            console.log('File read successfully, size:', fileBase64.length, 'base64 chars');
          }
          
          // Send as JSON
          return await sendBase64File(converterServiceUrl, fileBase64, fileName, fileType, format);
        } catch (readError) {
          if (__DEV__) {
            console.error('Failed to read file:', readError);
          }
          throw new Error(`Failed to read file: ${readError instanceof Error ? readError.message : 'Unknown error'}`);
        }
      }
    }
    
    // If no converterServiceUrl provided, throw error (backend is required)
    throw new Error('File conversion requires a backend service. Please configure the converter service URL.');
  },

  // POST /api/tickets - Create a new ticket
  async postTicket(token: string | null, ticketData: { projectId: string; subject: string; message: string }) {
    try {
      const response = await callAuthBackend<{
        id: string;
        projectId: string;
        subject: string;
        message: string;
        status: string;
        userId: number;
        userName: string;
        createdAt: string;
        updatedAt: string;
      }>("/api/tickets", "POST", ticketData, token);
      return {
        ok: true,
        data: response,
        status: 201
      };
    } catch (error: any) {
      return {
        ok: false,
        data: null,
        status: error.status || 500,
        message: error.message || 'Failed to create ticket'
      };
    }
  },

  // POST /api/projects/:projectId/files - Upload a file to a project
  async uploadFile(token: string | null, projectId: string, fileData: { fileName: string; fileUri?: string; fileData?: string }) {
    try {
      const response = await callAuthBackend<{
        id: string;
        projectId: string;
        name: string;
        url: string;
        uploadedAt: string;
      }>(`/api/projects/${projectId}/files`, "POST", {
        fileName: fileData.fileName,
        fileUri: fileData.fileUri,
        fileData: fileData.fileData
      }, token);
      return {
        ok: true,
        data: response,
        status: 201
      };
    } catch (error: any) {
      return {
        ok: false,
        data: null,
        status: error.status || 500,
        message: error.message || 'Failed to upload file'
      };
    }
  },

  // POST /api/invoices - Upload an invoice/receipt
  async uploadInvoice(token: string | null, invoiceData: {
    projectId: string;
    title: string;
    amount: string;
    currency?: string;
    issuedOn?: string;
    dueOn?: string;
    receiptUri?: string;
    receiptData?: string;
  }) {
    try {
      const response = await callAuthBackend<{
        id: string;
        projectId: string;
        title: string;
        amount: number;
        currency: string;
        issuedOn: string;
        dueOn: string;
        status: string;
        receiptUrl: string;
        createdAt: string;
        updatedAt: string;
      }>("/api/invoices", "POST", invoiceData, token);
      return {
        ok: true,
        data: response,
        status: 201
      };
    } catch (error: any) {
      return {
        ok: false,
        data: null,
        status: error.status || 500,
        message: error.message || 'Failed to create invoice'
      };
    }
  },

  // POST /api/send-project-confirmation-email - Send project confirmation email
  async sendProjectConfirmationEmail(email: string, name: string, projectName: string, serviceType: string) {
    try {
      const response = await callAuthBackend<{ message: string }>("/api/send-project-confirmation-email", "POST", {
        email,
        name,
        projectName,
        serviceType
      });
      return {
        ok: true,
        data: { message: response.message } as { message: string },
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: {} as { message: string },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to send project confirmation email'
      };
    }
  },

  // Project Requests API
  async submitProjectRequest(request: any, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; request: any }>(
        "/api/project-requests",
        "POST",
        request,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      // If backend fails, still return success so local storage can be used as fallback
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to submit project request'
      };
    }
  },

  async getProjectRequests(token?: string | null) {
    try {
      const response = await callAuthBackend<{ requests: any[] }>(
        "/api/project-requests",
        "GET",
        undefined,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      // If backend fails, return empty array so local storage can be used as fallback
      return {
        ok: false,
        data: { requests: [] },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to fetch project requests'
      };
    }
  },

  async updateProjectRequest(requestId: string, updates: any, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; request: any }>(
        `/api/project-requests/${requestId}`,
        "PUT",
        updates,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to update project request'
      };
    }
  },

  // Agent Requests API
  async submitAgentRequest(request: any, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; request: any }>(
        "/api/agent-requests",
        "POST",
        request,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to submit agent request'
      };
    }
  },

  async getAgentRequests(token?: string | null) {
    try {
      const response = await callAuthBackend<{ requests: any[] }>(
        "/api/agent-requests",
        "GET",
        undefined,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { requests: [] },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to fetch agent requests'
      };
    }
  },

  async updateAgentRequest(requestId: string, updates: any, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; message: string }>(
        `/api/agent-requests/${requestId}`,
        "PUT",
        updates,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to update agent request'
      };
    }
  },

  // Tool History API
  async submitToolHistory(entry: any, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; entry: any }>(
        "/api/tool-history",
        "POST",
        entry,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to submit tool history'
      };
    }
  },

  async getToolHistory(limit?: number, token?: string | null) {
    try {
      const query = limit ? `?limit=${limit}` : '';
      const response = await callAuthBackend<{ history: any[] }>(
        `/api/tool-history${query}`,
        "GET",
        undefined,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { history: [] },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to fetch tool history'
      };
    }
  },

  // Creator History API
  async submitCreatorHistory(entry: any, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; entry: any }>(
        "/api/creator-history",
        "POST",
        entry,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to submit creator history'
      };
    }
  },

  async getCreatorHistory(limit?: number, token?: string | null) {
    try {
      const query = limit ? `?limit=${limit}` : '';
      const response = await callAuthBackend<{ history: any[] }>(
        `/api/creator-history${query}`,
        "GET",
        undefined,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { history: [] },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to fetch creator history'
      };
    }
  },

  // User Preferences API
  async getUserPreferences(token?: string | null) {
    try {
      const response = await callAuthBackend<{ shortcuts: any; avatar: string | null }>(
        "/api/user-preferences",
        "GET",
        undefined,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { shortcuts: null, avatar: null },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to fetch user preferences'
      };
    }
  },

  async updateUserPreferences(preferences: { shortcuts?: any; avatar?: string }, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; message: string }>(
        "/api/user-preferences",
        "PUT",
        preferences,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to update user preferences'
      };
    }
  },

  // User Service Assignments API
  async getUserServiceAssignments(token?: string | null) {
    try {
      const response = await callAuthBackend<{ assignments: any[] }>(
        "/api/user-service-assignments",
        "GET",
        undefined,
        token
      );
      
      if (__DEV__) {
        console.log("[getUserServiceAssignments] Backend response:", {
          hasAssignments: !!response.assignments,
          assignmentCount: response.assignments?.length || 0,
          sampleAssignments: response.assignments?.slice(0, 3) || []
        });
      }
      
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      if (__DEV__) {
        console.warn("[getUserServiceAssignments] Error:", error);
      }
      return {
        ok: false,
        data: { assignments: [] },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to fetch service assignments'
      };
    }
  },

  async createUserServiceAssignment(assignment: { userEmail: string; serviceType: string; projectId?: string; progress?: number; dueDate?: string; assignedAt?: string }, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; assignment: any }>(
        "/api/user-service-assignments",
        "POST",
        assignment,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to create service assignment'
      };
    }
  },

  async deleteUserServiceAssignment(assignment: { userEmail: string; serviceType: string }, token?: string | null) {
    try {
      const response = await callAuthBackend<{ success: boolean; message: string }>(
        "/api/user-service-assignments",
        "DELETE",
        assignment,
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to delete service assignment'
      };
    }
  },

  // Push Notification Token Registration
  async registerPushToken(token: string | null, pushToken: string) {
    try {
      const response = await callAuthBackend<{ success: boolean; message: string }>(
        "/api/push-token",
        "POST",
        { pushToken },
        token
      );
      return {
        ok: true,
        data: response,
        status: 200
      };
    } catch (error: any) {
      return {
        ok: false,
        data: { success: false },
        status: error.message?.includes('400') ? 400 : error.message?.includes('404') ? 404 : 500,
        message: error.message || 'Failed to register push token'
      };
    }
  }
};

