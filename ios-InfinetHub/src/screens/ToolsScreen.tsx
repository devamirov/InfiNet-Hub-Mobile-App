import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Platform,
  Alert,
  Linking,
  Animated
} from "react-native";
import QRCode from "react-native-qrcode-svg";
// @ts-ignore
import { Ionicons } from "@expo/vector-icons";
import ViewShot from "react-native-view-shot";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { FormCard } from "@components/FormCard";
import { SectionHeader } from "@components/SectionHeader";
import { useAppData } from "@contexts/AppDataContext";
import { useAuth } from "@contexts/AuthContext";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";
import { api } from "@services/api";
import { saveItem, getItem, StorageKeys } from "@store/storage";
import type { ToolHistoryItem } from "@types";
import type { RouteProp } from "@react-navigation/native";
import type { TabParamList } from "@navigation/AppTabs";

type ToolsScreenProps = {
  route: RouteProp<TabParamList, "Tools">;
};

// Helper function for user-specific Tools UI state key
const getUserToolsUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.TOOLS_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.TOOLS_UI_STATE}:${sanitizedEmail}`;
};

// Type for Tools UI state (all input fields, results, selections)
type ToolsUIState = {
  // Domain Availability
  domain: string;
  domainStatus: string | null;
  // QR Code Generator
  qrUrl: string;
  qrLabel: string;
  qrData: Record<string, unknown> | null;
  // File Converter
  fileToConvert: SelectedFile | null;
  targetFormat: FileFormatOption;
  fileNameInput: string;
  isConverting: boolean;
  conversionMessage: string | null;
  conversionProgress: number;
  conversionResult: { uri: string; fileName: string; size?: number } | null;
  // SEO Preview
  seoTitle: string;
  seoDescription: string;
  seoUrl: string;
  seoPreview: Record<string, unknown> | null;
  // Business Name Generator
  businessNameKeywords: string;
  businessNames: Array<{ name: string; availability: string; domain: string }>;
  // Color Palette Generator
  colorBase: string;
  colorPalette: Array<{ hex: string; type: string; percentages?: string }> | null;
  // URL Shortener
  urlToShorten: string;
  customSlug: string;
  shortUrl: { shortUrl: string; qrCode?: string } | null;
  // UTM Generator
  utmUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmTerm: string;
  utmContent: string;
  utmResult: string | null;
  // Speed Test
  speedUrl: string;
  speedMetrics: Record<string, number | string> | null;
  // WHOIS Lookup
  whoisDomain: string;
  whoisResult: { domain: string; whois: Record<string, unknown>; raw: string } | null;
  // IP Address Lookup
  ipAddress: string;
  ipResult: { ip: string; location: string; isp: string; country: string; city?: string } | null;
  // Image Resizer
  imageToResize: SelectedFile | null;
  resizeWidth: string;
  resizeHeight: string;
  maintainAspectRatio: boolean;
  compressionQuality: string;
  resizeResult: { uri: string; size: number; originalSize: number } | null;
  // Favicon Generator
  imageForFavicon: SelectedFile | null;
  faviconResult: Array<{ size: string; uri: string; format: string }> | null;
};

// Text formats (client-side)
type TextFormatOption = "TXT" | "MD" | "JSON" | "CSV" | "HTML";
// Image formats (backend)
type ImageFormatOption = "JPG" | "JPEG" | "PNG" | "WEBP" | "GIF" | "BMP" | "TIFF" | "AVIF";
// Document formats (backend)
type DocumentFormatOption = "PDF" | "DOCX" | "DOC" | "XLSX" | "XLS" | "PPTX" | "PPT" | "ODT" | "ODS" | "ODP" | "RTF";
type FileFormatOption = TextFormatOption | ImageFormatOption | DocumentFormatOption;

type SelectedFile = {
  name: string;
  uri: string | null;
  size?: number | null;
  mimeType?: string | null;
};

// Converter service URL - set this to your Contabo server IP/domain
// NOTE: Server must support HTTPS for this to work. If using HTTP, set EXPO_PUBLIC_CONVERTER_SERVICE_URL environment variable.
const CONVERTER_SERVICE_URL = process.env.EXPO_PUBLIC_CONVERTER_SERVICE_URL || "https://infinet.services";

const TEXT_FORMAT_OPTIONS: TextFormatOption[] = ["TXT", "MD", "JSON", "CSV", "HTML"];
const IMAGE_FORMAT_OPTIONS: ImageFormatOption[] = ["JPG", "PNG", "WEBP", "GIF", "BMP", "TIFF"];
const DOCUMENT_FORMAT_OPTIONS: DocumentFormatOption[] = ["PDF", "DOCX", "DOC", "XLSX", "PPTX", "ODT"];
const FILE_FORMAT_OPTIONS: FileFormatOption[] = [
  ...TEXT_FORMAT_OPTIONS,
  ...IMAGE_FORMAT_OPTIONS,
  ...DOCUMENT_FORMAT_OPTIONS
];

const formatFileSize = (bytes?: number | null) => {
  if (typeof bytes !== "number" || Number.isNaN(bytes)) {
    return null;
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
};

const stripExtension = (name: string) => name.replace(/\.[^/.]+$/, "");

const jsonToCsv = (data: unknown): string | null => {
  if (!Array.isArray(data) || data.length === 0 || typeof data[0] !== "object") {
    return null;
  }
  const firstRow = data[0] as Record<string, unknown>;
  const headers = Object.keys(firstRow);
  const rows = (data as Record<string, unknown>[]).map((row) =>
    headers
      .map((header) => {
        const value = row[header];
        if (value === null || value === undefined) {
          return "";
        }
        const cell = String(value).replace(/"/g, '""');
        return cell.includes(",") || cell.includes("\n") || cell.includes("\"") ? `"${cell}"` : cell;
      })
      .join(",")
  );
  return [headers.join(","), ...rows].join("\n");
};

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const convertContentForFormat = (content: string, format: FileFormatOption): string => {
  switch (format) {
    case "JSON": {
      try {
        const parsed = JSON.parse(content);
        return JSON.stringify(parsed, null, 2);
      } catch (error) {
        return JSON.stringify({ content }, null, 2);
      }
    }
    case "CSV": {
      try {
        const parsed = JSON.parse(content);
        const csv = jsonToCsv(parsed);
        return csv ?? content;
      } catch (error) {
        return content;
      }
    }
    case "HTML": {
      return `<!DOCTYPE html>\n<html><head><meta charset="utf-8" /></head><body><pre>${escapeHtml(content)}</pre></body></html>`;
    }
    case "MD":
    case "TXT":
    default:
      return content;
  }
};

const getMimeTypeForFormat = (format: FileFormatOption): string => {
  switch (format) {
    // Text formats
    case "JSON":
      return "application/json";
    case "CSV":
      return "text/csv";
    case "MD":
      return "text/markdown";
    case "HTML":
      return "text/html";
    case "TXT":
      return "text/plain";
    // Image formats
    case "JPG":
    case "JPEG":
      return "image/jpeg";
    case "PNG":
      return "image/png";
    case "WEBP":
      return "image/webp";
    case "GIF":
      return "image/gif";
    case "BMP":
      return "image/bmp";
    case "TIFF":
      return "image/tiff";
    case "AVIF":
      return "image/avif";
    // Document formats
    case "PDF":
      return "application/pdf";
    case "DOCX":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "DOC":
      return "application/msword";
    case "XLSX":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "XLS":
      return "application/vnd.ms-excel";
    case "PPTX":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case "PPT":
      return "application/vnd.ms-powerpoint";
    case "ODT":
      return "application/vnd.oasis.opendocument.text";
    case "ODS":
      return "application/vnd.oasis.opendocument.spreadsheet";
    case "ODP":
      return "application/vnd.oasis.opendocument.presentation";
    case "RTF":
      return "application/rtf";
    default:
      return "application/octet-stream";
  }
};

// All conversions now use backend (including text formats)
const requiresBackend = (format: FileFormatOption): boolean => {
  return true; // All formats use backend now
};

// Get supported output formats based on input file type
const getSupportedFormats = (fileName: string | null): FileFormatOption[] => {
  if (!fileName) {
    // Show all formats when no file is selected
    return FILE_FORMAT_OPTIONS;
  }
  
  const ext = getFileExtension(fileName).toLowerCase();
  const inputFormat = ext.toUpperCase() as FileFormatOption;
  
  // Text files (TXT, MD, JSON, HTML) can convert to other text formats and PDF
  if (['txt', 'md', 'json', 'html'].includes(ext)) {
    const formats: FileFormatOption[] = [...TEXT_FORMAT_OPTIONS, 'PDF' as FileFormatOption];
    // Remove the input format from options
    return formats.filter(f => f !== inputFormat);
  }
  
  // CSV can convert to spreadsheet formats (XLSX, XLS, ODS) and other text formats
  if (ext === 'csv') {
    const formats: FileFormatOption[] = [
      'XLSX' as FileFormatOption,
      'XLS' as FileFormatOption,
      'ODS' as FileFormatOption,
      'CSV' as FileFormatOption, // Keep CSV for formatting
      ...TEXT_FORMAT_OPTIONS.filter(f => f !== 'CSV'), // Other text formats
      'PDF' as FileFormatOption
    ];
    // Remove CSV from options (input format)
    return formats.filter(f => f !== 'CSV');
  }
  
  // Image files can convert to other image formats or PDF
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff', 'avif'].includes(ext)) {
    const formats: FileFormatOption[] = [...IMAGE_FORMAT_OPTIONS, 'PDF' as FileFormatOption];
    // Remove the input format from options (handle JPEG/JPG)
    return formats.filter(f => {
      if (ext === 'jpg' || ext === 'jpeg') {
        return f !== 'JPG' && f !== 'JPEG';
      }
      return f !== inputFormat;
    });
  }
  
  // PDF can convert to images (PNG, JPG) and some document formats
  // PDF → DOCX/DOC works (with workaround), but PDF → HTML/TXT/RTF often fails
  if (ext === 'pdf') {
    const formats: FileFormatOption[] = [
      'PNG' as FileFormatOption, 
      'JPG' as FileFormatOption, 
      'DOCX' as FileFormatOption,
      'DOC' as FileFormatOption,
      'ODT' as FileFormatOption
    ];
    return formats;
  }
  
  // Word documents (DOCX, DOC, ODT, RTF) can convert to PDF and other word formats
  // DOCX/DOC → HTML/TXT works, but be conservative
  if (['docx', 'doc'].includes(ext)) {
    const formats: FileFormatOption[] = [
      'PDF' as FileFormatOption,
      'DOCX' as FileFormatOption,
      'DOC' as FileFormatOption,
      'ODT' as FileFormatOption,
      'RTF' as FileFormatOption
    ];
    // Remove the input format from options
    return formats.filter(f => f !== inputFormat);
  }
  
  // ODT and RTF - more limited conversions
  if (['odt', 'rtf'].includes(ext)) {
    const formats: FileFormatOption[] = [
      'PDF' as FileFormatOption,
      'DOCX' as FileFormatOption,
      'DOC' as FileFormatOption,
      'ODT' as FileFormatOption,
      'RTF' as FileFormatOption
    ];
    // Remove the input format from options
    return formats.filter(f => f !== inputFormat);
  }
  
  // Spreadsheets (XLSX, XLS, ODS) can convert to other spreadsheet formats and PDF
  // CANNOT convert to word documents (DOCX/DOC/ODT) or presentations (PPTX/PPT/ODP)
  if (['xlsx', 'xls', 'ods'].includes(ext)) {
    const formats: FileFormatOption[] = [
      'PDF' as FileFormatOption,
      'XLSX' as FileFormatOption,
      'XLS' as FileFormatOption,
      'ODS' as FileFormatOption,
      'CSV' as FileFormatOption
    ];
    // Remove the input format from options
    return formats.filter(f => f !== inputFormat);
  }
  
  // Presentations (PPTX, PPT, ODP) can convert to other presentation formats and PDF
  // CANNOT convert to word documents (DOCX/DOC/ODT) or spreadsheets (XLSX/XLS/ODS)
  if (['pptx', 'ppt', 'odp'].includes(ext)) {
    const formats: FileFormatOption[] = [
      'PDF' as FileFormatOption,
      'PPTX' as FileFormatOption,
      'PPT' as FileFormatOption,
      'ODP' as FileFormatOption
    ];
    // Remove the input format from options
    return formats.filter(f => f !== inputFormat);
  }
  
  // Unknown file type - show all formats except the input format
  return FILE_FORMAT_OPTIONS.filter(f => f !== inputFormat);
};

// Get file extension from filename
const getFileExtension = (filename: string): string => {
  return filename.split('.').pop()?.toLowerCase() || '';
};

// Check if file extension is supported for conversion
const isSupportedFileType = (filename: string): boolean => {
  const ext = getFileExtension(filename).toLowerCase();
  
  // Supported text formats
  if (['txt', 'md', 'json', 'csv', 'html'].includes(ext)) return true;
  
  // Supported image formats
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff', 'avif'].includes(ext)) return true;
  
  // Supported document formats
  if (['pdf', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'rtf'].includes(ext)) return true;
  
  // Not supported
  return false;
};

const formatSeoScore = (input: unknown) => {
  const value =
    typeof input === "number"
      ? input
      : typeof input === "string" && input.trim() !== ""
      ? Number(input.trim())
      : NaN;
  if (Number.isNaN(value)) {
    return { badge: "⬜", label: "Not available", score: null as number | null };
  }
  const score = Math.max(0, Math.min(100, Math.round(value)));
  if (score >= 85) {
    return { badge: "🟩", label: "Good", score };
  }
  if (score >= 50) {
    return { badge: "🟧", label: "Needs improvement", score };
  }
  return { badge: "🟥", label: "Poor", score };
};

const extractKeywords = (value: string) =>
  (value.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => word.length > 3);

const calculateRankMathScore = ({
  title,
  description,
  url
}: {
  title: string;
  description: string;
  url: string;
}) => {
  let score = 0;
  const cleanTitle = title.trim();
  const cleanDescription = description.trim();
  const titleLength = cleanTitle.length;
  const descriptionLength = cleanDescription.length;

  // Title weighting (max 30)
  if (titleLength >= 45 && titleLength <= 65) {
    score += 30;
  } else if (titleLength >= 35 && titleLength <= 75) {
    score += 24;
  } else if (titleLength >= 25 && titleLength <= 85) {
    score += 18;
  } else {
    score += 10;
  }

  // Description weighting (max 25)
  if (descriptionLength >= 130 && descriptionLength <= 160) {
    score += 25;
  } else if (descriptionLength >= 110 && descriptionLength <= 180) {
    score += 18;
  } else if (descriptionLength >= 90 && descriptionLength <= 200) {
    score += 12;
  } else {
    score += 6;
  }

  let slug = "";
  let depth = 0;
  let host = "";
  let tld = "";
  try {
    const parsed = new URL(url.trim());
    host = parsed.hostname.toLowerCase();
    slug = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    depth = slug.split("/").filter(Boolean).length;
    const hostSegments = host.split(".").filter(Boolean);
    if (hostSegments.length) {
      tld = hostSegments[hostSegments.length - 1];
    }
  } catch {
    const trimmed = url.trim().toLowerCase();
    host = trimmed;
    slug = trimmed;
  }

  const slugLength = slug.replace(/\//g, "").length;
  if (slugLength > 0) {
    if (slugLength <= 60) {
      score += 12;
    } else if (slugLength <= 80) {
      score += 8;
    } else {
      score += 4;
    }
    if (/\d/.test(slug)) {
      score -= 4;
    }
  }

  if (depth <= 1) {
    score += 8;
  } else if (depth <= 3) {
    score += 5;
  } else {
    score += 2;
  }

  const titleKeywords = extractKeywords(cleanTitle);
  const uniqueKeywords = Array.from(new Set(titleKeywords)).slice(0, 4);
  const descriptionTokens = extractKeywords(cleanDescription);
  const slugTokens = extractKeywords(slug.replace(/\//g, " "));
  const hostTokens = extractKeywords(host.replace(/\./g, " "));

  let keywordScore = 0;
  uniqueKeywords.forEach((keyword) => {
    const inDescription = descriptionTokens.includes(keyword);
    const inSlug = slugTokens.includes(keyword);
    const inHost = hostTokens.includes(keyword);
    if (inDescription) keywordScore += 6;
    if (inSlug) keywordScore += 6;
    if (inHost) keywordScore += 4;
  });
  score += Math.min(24, keywordScore);

  const tldWeights: Record<string, number> = {
    com: 12,
    org: 11,
    net: 11,
    io: 10,
    services: 10,
    dev: 9,
    co: 9,
    app: 9,
    ai: 9,
    online: 7,
    site: 7,
    info: 7
  };
  score += tldWeights[tld] ?? 6;

  score = Math.max(0, Math.min(100, Math.round(score)));
  return score;
};

// Helper function to parse WHOIS contact information from raw text
const parseWhoisContact = (rawText: string, contactType: 'registrant' | 'admin' | 'tech') => {
  if (!rawText) return null;
  
  const lines = rawText.split('\n');
  const contact: Record<string, string> = {};
  let inSection = false;
  let sectionStartIndex = -1;
  
  const sectionPatterns = {
    registrant: /registrant\s*(?:contact|information|details)?/i,
    admin: /admin(?:istrative)?\s*(?:contact|information|details)?/i,
    tech: /tech(nical)?\s*(?:contact|information|details)?/i
  };
  
  // More comprehensive patterns to match various WHOIS formats
  const patterns = {
    name: [
      /(?:name|contact name|person|registrant name|admin name|tech name):\s*(.+)/i,
      /^name:\s*(.+)/i
    ],
    email: [
      /(?:email|e-mail|email address|registrant email|admin email|tech email):\s*(.+)/i,
      /^email:\s*(.+)/i,
      /^e-mail:\s*(.+)/i
    ],
    phone: [
      /(?:phone|telephone|tel|phone number|registrant phone|admin phone|tech phone):\s*(.+)/i,
      /^phone:\s*(.+)/i,
      /^tel:\s*(.+)/i
    ],
    fax: [
      /(?:fax|facsimile|fax number|registrant fax|admin fax|tech fax):\s*(.+)/i,
      /^fax:\s*(.+)/i
    ],
    organization: [
      /(?:organization|org|company|organisation|registrant organization|admin organization|tech organization):\s*(.+)/i,
      /^organization:\s*(.+)/i,
      /^org:\s*(.+)/i
    ],
    address: [
      /(?:address|street|street address|registrant address|admin address|tech address):\s*(.+)/i,
      /^address:\s*(.+)/i,
      /^street:\s*(.+)/i
    ],
    city: [
      /(?:city|registrant city|admin city|tech city):\s*(.+)/i,
      /^city:\s*(.+)/i
    ],
    state: [
      /(?:state|province|region|registrant state|admin state|tech state):\s*(.+)/i,
      /^state:\s*(.+)/i,
      /^province:\s*(.+)/i
    ],
    zip: [
      /(?:zip|postal code|postcode|zip code|registrant zip|admin zip|tech zip):\s*(.+)/i,
      /^zip:\s*(.+)/i,
      /^postal code:\s*(.+)/i
    ],
    country: [
      /(?:country|registrant country|admin country|tech country):\s*(.+)/i,
      /^country:\s*(.+)/i
    ]
  };
  
  // Find the section start - try multiple patterns
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('%') || line.startsWith('#')) continue;
    
    const lowerLine = line.toLowerCase();
    
    // Check if we're entering the contact section
    if (sectionPatterns[contactType].test(lowerLine)) {
      inSection = true;
      sectionStartIndex = i;
      break;
    }
    
    // Also check for common variations like "Registrant:" or "Registrant Contact:"
    if (contactType === 'registrant' && (lowerLine.startsWith('registrant:') || lowerLine.startsWith('registrant contact:'))) {
      inSection = true;
      sectionStartIndex = i;
      break;
    }
    if (contactType === 'admin' && (lowerLine.startsWith('admin:') || lowerLine.startsWith('administrative contact:') || lowerLine.startsWith('admin contact:'))) {
      inSection = true;
      sectionStartIndex = i;
      break;
    }
    if (contactType === 'tech' && (lowerLine.startsWith('tech:') || lowerLine.startsWith('technical contact:') || lowerLine.startsWith('tech contact:'))) {
      inSection = true;
      sectionStartIndex = i;
      break;
    }
  }
  
  // If section not found, try to parse anyway by looking for contact-type specific fields throughout
  if (!inSection) {
    // Try to find fields that are specific to this contact type
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('%') || line.startsWith('#')) continue;
      
      const lowerLine = line.toLowerCase();
      const contactPrefix = contactType === 'registrant' ? 'registrant' : contactType === 'admin' ? 'admin' : 'tech';
      
      // Look for fields prefixed with contact type
      if (lowerLine.includes(contactPrefix) && (
        lowerLine.includes('name:') || lowerLine.includes('email:') || 
        lowerLine.includes('phone:') || lowerLine.includes('organization:')
      )) {
        inSection = true;
        sectionStartIndex = Math.max(0, i - 2); // Start a bit before to catch section header
        break;
      }
    }
    
    // If still not found, parse aggressively from entire text (for cases like .services TLD)
    if (!inSection) {
      inSection = true;
      sectionStartIndex = 0; // Start from beginning
    }
  }
  
  // Parse fields within the section
  for (let i = sectionStartIndex; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('%') || line.startsWith('#')) continue;
    
    const lowerLine = line.toLowerCase();
    
    // Check if we're leaving the contact section (entering another major section)
    if (i > sectionStartIndex && inSection) {
      // Stop if we hit another contact section or major section
      if ((contactType === 'registrant' && (lowerLine.includes('admin') || lowerLine.includes('tech'))) ||
          (contactType === 'admin' && lowerLine.includes('tech')) ||
          lowerLine.includes('name server') || 
          lowerLine.includes('domain status') ||
          lowerLine.includes('registrar') && i > sectionStartIndex + 5) {
        // But allow if it's part of the current section (like "Registrant Country")
        if (!lowerLine.includes(contactType === 'registrant' ? 'registrant' : 
                                contactType === 'admin' ? 'admin' : 'tech')) {
          break;
        }
      }
    }
    
    if (inSection) {
      const lowerLine = line.toLowerCase();
      const contactPrefix = contactType === 'registrant' ? 'registrant' : contactType === 'admin' ? 'admin' : 'tech';
      
      // Try to match each pattern type
      for (const [key, patternList] of Object.entries(patterns)) {
        if (!contact[key]) { // Only set if not already found
          // First try patterns with contact prefix (e.g., "Registrant Name:", "Admin Email:")
          const prefixedPattern = new RegExp(`${contactPrefix}\\s+(?:${key}|${key === 'name' ? 'name|person' : key === 'email' ? 'email|e-mail' : key === 'phone' ? 'phone|tel' : key}):\\s*(.+)`, 'i');
          const prefixedMatch = line.match(prefixedPattern);
          if (prefixedMatch) {
            contact[key] = prefixedMatch[1].trim();
            continue;
          }
          
          // Then try standard patterns - but only if line contains contact prefix or we're in a section
          // For registrant, also try without prefix if no section was found
          const shouldTryStandardPatterns = lowerLine.includes(contactPrefix) || 
                                           (contactType === 'registrant' && sectionStartIndex === 0) ||
                                           (sectionStartIndex > 0 && i >= sectionStartIndex);
          
          if (shouldTryStandardPatterns) {
            for (const pattern of patternList) {
              const match = line.match(pattern);
              if (match) {
                // For registrant type, prefer lines that mention registrant
                if (contactType === 'registrant' && !lowerLine.includes('registrant') && 
                    (lowerLine.includes('admin') || lowerLine.includes('tech'))) {
                  continue; // Skip admin/tech fields when looking for registrant
                }
                contact[key] = match[1].trim();
                break;
              }
            }
          }
        }
      }
      
      // Also handle continuation lines (indented lines that continue previous field)
      // Check if this line is indented and might be a continuation
      if (line.startsWith(' ') || line.startsWith('\t')) {
        const trimmed = line.trim();
        // If it looks like it might be part of an address or organization name
        if (trimmed && !trimmed.includes(':') && (contact.address || contact.organization)) {
          // Could be a continuation - for now, we'll skip these as they're complex to parse
        }
      }
    }
  }
  
  return Object.keys(contact).length > 0 ? contact : null;
};

const filterRedactedValue = (val?: string | null): string | null => {
  if (val === null || val === undefined) return null;
  const normalized = String(val).trim();
  if (!normalized) return null;
  const lower = normalized.toLowerCase();
  if (
    lower === 'redacted' ||
    lower === '[redacted]' ||
    lower === '(redacted)' ||
    lower.includes('redacted')
  ) {
    return null;
  }
  return normalized;
};

const ToolsScreen: React.FC<ToolsScreenProps> = ({ route }) => {
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const isValidDomain = (value: string) => {
    if (!value) {
      return false;
    }
    const domainPattern = /^(?!-)(?:[a-zA-Z0-9-]{1,63}\.)+[a-zA-Z]{2,}$/;
    return domainPattern.test(value.trim());
  };

  const isValidUrl = (value: string) => {
    if (!value) {
      return false;
    }
    try {
      // Normalize the URL to lowercase protocol before parsing
      const trimmed = value.trim();
      const normalized = trimmed.replace(/^(https?):\/\//i, (match) => match.toLowerCase());
      const parsed = new URL(normalized);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  };
  const { token, user } = useAuth();
  const {
    runDomainCheck,
    runWhoisLookup,
    createQrCode,
    generateSeoPreview,
    generateBusinessNames,
    generateColorPalette,
    shortenUrl,
    generateUtmUrl,
    runSpeedTest,
    loadToolHistory,
    appendToolHistory,
    toolHistory,
    cacheVersion
  } = useAppData();

  const [domain, setDomain] = useState("");
  const [domainStatus, setDomainStatus] = useState<string | null>(null);
  const [isCheckingDomain, setIsCheckingDomain] = useState(false);
  const [isShorteningUrl, setIsShorteningUrl] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isLookingUpWhois, setIsLookingUpWhois] = useState(false);
  const [isLookingUpIp, setIsLookingUpIp] = useState(false);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [isGeneratingFavicon, setIsGeneratingFavicon] = useState(false);
  const [isGeneratingPalette, setIsGeneratingPalette] = useState(false);
  const [isGeneratingNames, setIsGeneratingNames] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isGeneratingUtm, setIsGeneratingUtm] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const [qrLabel, setQrLabel] = useState("");
  const [qrData, setQrData] = useState<Record<string, unknown> | null>(null);
  const qrSvgRef = useRef<QRCode | null>(null);
  const qrViewShotRef = useRef<ViewShot | null>(null);
  const shortUrlQrRef = useRef<QRCode | null>(null);
  const [fileToConvert, setFileToConvert] = useState<SelectedFile | null>(null);
  const [targetFormat, setTargetFormat] = useState<FileFormatOption>(FILE_FORMAT_OPTIONS[0]);
  
  // Get supported formats based on selected file
  const supportedFormats = useMemo(() => {
    const formats = getSupportedFormats(fileToConvert?.name ?? null);
    return formats;
  }, [fileToConvert?.name]);
  
  // Reset target format if current selection is not supported
  useEffect(() => {
    if (fileToConvert && !supportedFormats.includes(targetFormat) && supportedFormats.length > 0) {
      setTargetFormat(supportedFormats[0]);
    }
  }, [fileToConvert, supportedFormats, targetFormat]);
  
  const [isConverting, setIsConverting] = useState(false);
  const [conversionMessage, setConversionMessage] = useState<string | null>(null);
  const [conversionProgress, setConversionProgress] = useState<number>(0);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const [fileNameInput, setFileNameInput] = useState<string>("");
  const [conversionResult, setConversionResult] = useState<{ uri: string; fileName: string; size?: number } | null>(null);
  
  // Animate progress bar
  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: conversionProgress,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [conversionProgress, progressAnim]);
  const isWeb = Platform.OS === "web";
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [seoUrl, setSeoUrl] = useState("");
  const [seoPreview, setSeoPreview] = useState<Record<string, unknown> | null>(null);
  const [businessNameKeywords, setBusinessNameKeywords] = useState("");
  const [businessNames, setBusinessNames] = useState<Array<{ name: string; availability: string; domain: string }>>([]);
  const [colorBase, setColorBase] = useState("");
  const [colorPalette, setColorPalette] = useState<Array<{ hex: string; type: string; percentages?: string }> | null>(null);
  const [urlToShorten, setUrlToShorten] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [shortUrl, setShortUrl] = useState<{ shortUrl: string; qrCode?: string } | null>(null);
  const [utmUrl, setUtmUrl] = useState("");
  const [utmSource, setUtmSource] = useState("");
  const [utmMedium, setUtmMedium] = useState("");
  const [utmCampaign, setUtmCampaign] = useState("");
  const [utmTerm, setUtmTerm] = useState("");
  const [utmContent, setUtmContent] = useState("");
  const [utmResult, setUtmResult] = useState<string | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const speedCacheRef = useRef<Record<string, Record<string, number | string>>>({});
  const fileConverterRef = useRef<View>(null);
  const qrCodeGeneratorRef = useRef<View>(null);
  const seoPreviewRef = useRef<View>(null);
  const businessNameGeneratorRef = useRef<View>(null);
  const colorPaletteRef = useRef<View>(null);
  const urlShortenerRef = useRef<View>(null);
  const utmGeneratorRef = useRef<View>(null);
  const speedTestRef = useRef<View>(null);
  const whoisLookupRef = useRef<View>(null);
  const ipLookupRef = useRef<View>(null);
  const imageResizerRef = useRef<View>(null);
  const faviconGeneratorRef = useRef<View>(null);
  const [speedUrl, setSpeedUrl] = useState("");
  const [speedMetrics, setSpeedMetrics] = useState<Record<string, number | string> | null>(null);
  const [whoisDomain, setWhoisDomain] = useState("");
  const [whoisResult, setWhoisResult] = useState<{ domain: string; whois: Record<string, unknown>; raw: string } | null>(null);
  const [ipAddress, setIpAddress] = useState("");
  const [ipResult, setIpResult] = useState<{ ip: string; location: string; isp: string; country: string; city?: string } | null>(null);
  const [imageToResize, setImageToResize] = useState<SelectedFile | null>(null);
  const [resizeWidth, setResizeWidth] = useState("");
  const [resizeHeight, setResizeHeight] = useState("");
  const [maintainAspectRatio, setMaintainAspectRatio] = useState(true);
  const [compressionQuality, setCompressionQuality] = useState("80");
  const [resizeResult, setResizeResult] = useState<{ uri: string; size: number; originalSize: number } | null>(null);
  const [imageForFavicon, setImageForFavicon] = useState<SelectedFile | null>(null);
  const [faviconResult, setFaviconResult] = useState<Array<{ size: string; uri: string; format: string }> | null>(null);
  const seoScoreDetails = formatSeoScore((seoPreview as { score?: unknown } | null)?.score);

  useEffect(() => {
    loadToolHistory().catch((error) => {
      if (__DEV__) {
        console.warn("History load failed", error);
      }
    });
  }, [loadToolHistory]);

  // Clear conversion result when cache is cleared
  useEffect(() => {
    if (cacheVersion > 0) {
      // Cache was cleared - clear conversion result
      setConversionResult(null);
      setConversionMessage(null);
      setConversionProgress(0);
    }
  }, [cacheVersion]);

  // Load Tools UI state from storage
  useEffect(() => {
    const loadToolsUIState = async () => {
      try {
        const key = getUserToolsUIStateKey(user?.email);
        const stored = await getItem<ToolsUIState>(key);
        if (stored) {
          setDomain(stored.domain ?? "");
          setDomainStatus(stored.domainStatus ?? null);
          setQrUrl(stored.qrUrl ?? "");
          setQrLabel(stored.qrLabel ?? "");
          setQrData(stored.qrData ?? null);
          setFileToConvert(stored.fileToConvert ?? null);
          setTargetFormat(stored.targetFormat ?? FILE_FORMAT_OPTIONS[0]);
          setFileNameInput(stored.fileNameInput ?? "");
          setIsConverting(stored.isConverting ?? false);
          setConversionMessage(stored.conversionMessage ?? null);
          setConversionProgress(stored.conversionProgress ?? 0);
          // Only load conversionResult if cache hasn't been cleared
          // If cacheVersion > 0, it means cache was cleared, so don't load old results
          if (cacheVersion === 0) {
            setConversionResult(stored.conversionResult ?? null);
          } else {
            setConversionResult(null);
          }
          setSeoTitle(stored.seoTitle ?? "");
          setSeoDescription(stored.seoDescription ?? "");
          setSeoUrl(stored.seoUrl ?? "");
          setSeoPreview(stored.seoPreview ?? null);
          setBusinessNameKeywords(stored.businessNameKeywords ?? "");
          setBusinessNames(stored.businessNames ?? []);
          setColorBase(stored.colorBase ?? "");
          setColorPalette(stored.colorPalette ?? null);
          setUrlToShorten(stored.urlToShorten ?? "");
          setCustomSlug(stored.customSlug ?? "");
          setShortUrl(stored.shortUrl ?? null);
          setUtmUrl(stored.utmUrl ?? "");
          setUtmSource(stored.utmSource ?? "");
          setUtmMedium(stored.utmMedium ?? "");
          setUtmCampaign(stored.utmCampaign ?? "");
          setUtmTerm(stored.utmTerm ?? "");
          setUtmContent(stored.utmContent ?? "");
          setUtmResult(stored.utmResult ?? null);
          setSpeedUrl(stored.speedUrl ?? "");
          setSpeedMetrics(stored.speedMetrics ?? null);
          setWhoisDomain(stored.whoisDomain ?? "");
          setWhoisResult(stored.whoisResult ?? null);
          setIpAddress(stored.ipAddress ?? "");
          setIpResult(stored.ipResult ?? null);
          setImageToResize(stored.imageToResize ?? null);
          setResizeWidth(stored.resizeWidth ?? "");
          setResizeHeight(stored.resizeHeight ?? "");
          setMaintainAspectRatio(stored.maintainAspectRatio ?? true);
          setCompressionQuality(stored.compressionQuality ?? "80");
          setResizeResult(stored.resizeResult ?? null);
          setImageForFavicon(stored.imageForFavicon ?? null);
          setFaviconResult(stored.faviconResult ?? null);
        }
      } catch (error) {
        if (__DEV__) {
          console.warn("Failed to load Tools UI state", error);
        }
      }
    };
    loadToolsUIState().catch(() => undefined);
  }, [user?.email, cacheVersion]);

  // Persist Tools UI state (debounced)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const state: ToolsUIState = {
        domain,
        domainStatus,
        qrUrl,
        qrLabel,
        qrData,
        fileToConvert,
        targetFormat,
        fileNameInput,
        isConverting,
        conversionMessage,
        conversionProgress,
        conversionResult,
        seoTitle,
        seoDescription,
        seoUrl,
        seoPreview,
        businessNameKeywords,
        businessNames,
        colorBase,
        colorPalette,
        urlToShorten,
        customSlug,
        shortUrl,
        utmUrl,
        utmSource,
        utmMedium,
        utmCampaign,
        utmTerm,
        utmContent,
        utmResult,
        speedUrl,
        speedMetrics,
        whoisDomain,
        whoisResult,
        ipAddress,
        ipResult,
        imageToResize,
        resizeWidth,
        resizeHeight,
        maintainAspectRatio,
        compressionQuality,
        resizeResult,
        imageForFavicon,
        faviconResult
      };
      const key = getUserToolsUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 1000); // Debounce for 1 second since there are many fields
    return () => clearTimeout(timeoutId);
  }, [
    domain, domainStatus, qrUrl, qrLabel, qrData, fileToConvert, targetFormat, fileNameInput,
    isConverting, conversionMessage, conversionProgress, seoTitle, seoDescription, seoUrl, seoPreview,
    businessNameKeywords, businessNames, colorBase, colorPalette, urlToShorten, customSlug, shortUrl,
    utmUrl, utmSource, utmMedium, utmCampaign, utmTerm, utmContent, utmResult, speedUrl, speedMetrics,
    whoisDomain, whoisResult, ipAddress, ipResult, imageToResize, resizeWidth, resizeHeight,
    maintainAspectRatio, compressionQuality, resizeResult, imageForFavicon, faviconResult, user?.email
  ]);

  useEffect(() => {
    if (!route.params?.tool) return;

    const scrollToRef = (ref: React.RefObject<View | null>, delay: number = 300) => {
      setTimeout(() => {
        if (ref.current) {
          ref.current.measure((x, y, width, height, pageX, pageY) => {
            scrollViewRef.current?.scrollTo({ y: y - 20, animated: true });
          });
        }
      }, delay);
    };

    switch (route.params.tool) {
      case "domain":
        setDomainStatus(null);
        requestAnimationFrame(() => {
          scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        });
        break;
      case "file-converter":
        scrollToRef(fileConverterRef);
        break;
      case "qr-code":
        scrollToRef(qrCodeGeneratorRef);
        break;
      case "seo-preview":
        scrollToRef(seoPreviewRef);
        break;
      case "business-name-generator":
        scrollToRef(businessNameGeneratorRef);
        break;
      case "color-palette":
        scrollToRef(colorPaletteRef);
        break;
      case "url-shortener":
        scrollToRef(urlShortenerRef);
        break;
      case "utm-generator":
        scrollToRef(utmGeneratorRef);
        break;
      case "speed-test":
        scrollToRef(speedTestRef);
        break;
      case "whois-lookup":
        scrollToRef(whoisLookupRef);
        break;
      case "ip-lookup":
        scrollToRef(ipLookupRef);
        break;
      case "image-resizer":
        scrollToRef(imageResizerRef);
        break;
      case "favicon-generator":
        scrollToRef(faviconGeneratorRef);
        break;
    }
  }, [route.params?.tool, route.params?.focusId]);

  useEffect(() => {
    setDomain("");
    setDomainStatus(null);
    setQrUrl("");
    setQrLabel("");
    setQrData(null);
    setFileToConvert(null);
    setTargetFormat(FILE_FORMAT_OPTIONS[0]);
    setIsConverting(false);
    setConversionMessage(null);
    setFileNameInput("");
    setSeoTitle("");
    setSeoDescription("");
    setSeoUrl("");
    setSeoPreview(null);
    setBusinessNameKeywords("");
    setBusinessNames([]);
    setColorBase("");
    setColorPalette(null);
    setUrlToShorten("");
    setCustomSlug("");
    setShortUrl(null);
    setUtmUrl("");
    setUtmSource("");
    setUtmMedium("");
    setUtmCampaign("");
    setUtmTerm("");
    setUtmContent("");
    setUtmResult(null);
    setSpeedUrl("");
    setSpeedMetrics(null);
    setWhoisDomain("");
    setWhoisResult(null);
    setIpAddress("");
    setIpResult(null);
    setImageToResize(null);
    setResizeWidth("");
    setResizeHeight("");
    setMaintainAspectRatio(true);
    setCompressionQuality("80");
    setResizeResult(null);
    setImageForFavicon(null);
    setFaviconResult(null);
    speedCacheRef.current = {};
  }, [cacheVersion]);

  const personalHistory = useMemo(() => {
    const aiStudioTools = ["Prompt Generator", "Content Creator", "Visuals Creator", "Image Generator", "Automation Insight Center", "Request an InfiNet Agent"];
    const filtered = toolHistory.filter((entry) => {
      const src = (entry as any).source;
      const hidden = (entry as any).hiddenFromTools;
      return !hidden && (src === "tools" || !src) && !aiStudioTools.includes(entry.tool);
    });
    if (token) {
      return filtered;
    }
    return filtered.filter((entry) => !entry.userId);
  }, [toolHistory, token]);

  const handleDomainCheck = async () => {
    if (!domain.trim()) {
      Alert.alert("Domain Availability", "Enter a domain before running a lookup.");
      return;
    }
    if (!isValidDomain(domain.trim())) {
      Alert.alert("Domain Availability", "Enter a valid domain (e.g. infinet.services).");
      return;
    }
    setIsCheckingDomain(true);
    try {
      const status = await runDomainCheck(domain);
      setDomainStatus(status);
    } finally {
      setIsCheckingDomain(false);
    }
  };

  const handleQrGenerate = async () => {
    if (!qrUrl.trim()) {
      Alert.alert("QR Code Generator", "Provide a URL to generate a QR code.");
      return;
    }
    if (!isValidUrl(qrUrl.trim())) {
      Alert.alert("QR Code Generator", "Enter a valid URL (including http/https).");
      return;
    }
    setIsGeneratingQr(true);
    try {
      const data = await createQrCode({ url: qrUrl, label: qrLabel });
      setQrData(data);
    } finally {
      setIsGeneratingQr(false);
    }
  };

  const handleShortUrlQrDownload = async () => {
    if (!shortUrl?.qrCode) {
      Alert.alert("Download Failed", "Generate a short URL with QR code first.");
      return;
    }

    const qrNode = shortUrlQrRef.current;
    const qrNodeWithMethod = qrNode as unknown as { toDataURL?: (callback: (data: string) => void) => void };
    if (!qrNode || typeof qrNodeWithMethod.toDataURL !== "function") {
      Alert.alert("Download Failed", "QR code not ready yet. Try again.");
      return;
    }

    const getBase64 = () =>
      new Promise<string>((resolve, reject) => {
        try {
          const toDataURLMethod = qrNodeWithMethod.toDataURL;
          if (!toDataURLMethod) {
            reject(new Error("toDataURL_not_available"));
      return;
    }
          toDataURLMethod((data: string) => {
            if (!data) {
              reject(new Error("empty_data"));
              return;
            }
            resolve(data.trim());
          });
        } catch (error) {
          reject(error);
        }
      });

    try {
      const raw = await getBase64();
      const isDataUrl = raw.startsWith("data:image");
      const cleanBase64 = isDataUrl ? raw.split(",")[1]?.replace(/\s+/g, "") ?? "" : raw.replace(/\s+/g, "");

      if (!cleanBase64) {
        throw new Error("invalid_base64");
      }

      if (Platform.OS === "web") {
        const doc = typeof document !== "undefined" ? document : null;
        if (!doc) {
          throw new Error("document_unavailable");
        }
        const link = doc.createElement("a");
        link.href = isDataUrl ? raw : `data:image/png;base64,${cleanBase64}`;
        link.download = `infinet-short-url-qr-${Date.now()}.png`;
        doc.body.appendChild(link);
        link.click();
        doc.body.removeChild(link);
        return;
      }

      const filePath = `${FileSystem.cacheDirectory}infinet-short-url-qr-${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(filePath, cleanBase64, {
        encoding: "base64"
      });

      let shared = false;
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(filePath, {
          dialogTitle: "Share QR Code",
          mimeType: "image/png"
        });
        shared = true;
      }

      if (!shared) {
        const permission = await MediaLibrary.requestPermissionsAsync();
        if (permission.status !== "granted" && (permission.status as string) !== "limited") {
          Alert.alert(
            "Permission needed",
            "Allow media access to save the QR code. Open settings now?",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Settings", onPress: () => Linking.openSettings() }
            ]
          );
          await FileSystem.deleteAsync(filePath, { idempotent: true }).catch(() => undefined);
          return;
        }

        await MediaLibrary.saveToLibraryAsync(filePath);
        Alert.alert("Saved", "QR code stored in your photo library.");
      }

      await FileSystem.deleteAsync(filePath, { idempotent: true }).catch(() => undefined);
    } catch (error) {
      if (__DEV__) {
        console.warn("Short URL QR download error", error);
      }
      Alert.alert("Download Failed", "Unable to save the QR code. Try again.");
    }
  };

  const handleQrDownload = async () => {
    if (!qrData) {
      Alert.alert("Download Failed", "Generate a QR code first.");
      return;
    }

    const labelText = qrLabel.trim();

    // For native with text, use ViewShot directly (no need to get QR base64 first)
    if (Platform.OS !== "web" && labelText && qrViewShotRef.current) {
      try {
        const filePath = `${FileSystem.cacheDirectory}infinet-qr-${Date.now()}.png`;
        const captureMethod = qrViewShotRef.current.capture;
        if (!captureMethod) {
          throw new Error("ViewShot capture method not available");
        }
        const uri = await captureMethod();
        if (uri) {
          // Copy the captured image to our desired location
          const capturedImageData = await FileSystem.readAsStringAsync(uri, {
            encoding: FileSystem.EncodingType.Base64
          });
          await FileSystem.writeAsStringAsync(filePath, capturedImageData, {
            encoding: "base64"
          });
          // Clean up the temporary file created by ViewShot
          await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);

          let shared = false;
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(filePath, {
              dialogTitle: "Share QR Code",
              mimeType: "image/png"
            });
            shared = true;
          }

          if (!shared) {
            const permission = await MediaLibrary.requestPermissionsAsync();
            if (permission.status !== "granted" && (permission.status as string) !== "limited") {
              Alert.alert(
                "Permission needed",
                "Allow media access to save the QR code. Open settings now?",
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Settings", onPress: () => Linking.openSettings() }
                ]
              );
              await FileSystem.deleteAsync(filePath, { idempotent: true }).catch(() => undefined);
              return;
            }

            await MediaLibrary.saveToLibraryAsync(filePath);
            Alert.alert("Saved", "QR code stored in your photo library.");
          }

          await FileSystem.deleteAsync(filePath, { idempotent: true }).catch(() => undefined);
          return;
        }
      } catch (viewShotError) {
        if (__DEV__) {
          console.warn("ViewShot capture failed, falling back to QR code only:", viewShotError);
        }
        // Fall through to regular QR code download
      }
    }

    // For web or native without text, use the regular QR code download
    const qrNode = qrSvgRef.current;
    const qrNodeWithMethod = qrNode as unknown as { toDataURL?: (callback: (data: string) => void) => void };
    if (!qrNode || typeof qrNodeWithMethod.toDataURL !== "function") {
      Alert.alert("Download Failed", "QR code not ready yet. Try again.");
      return;
    }

    const getBase64 = () =>
      new Promise<string>((resolve, reject) => {
        try {
          const toDataURLMethod = qrNodeWithMethod.toDataURL;
          if (!toDataURLMethod) {
            reject(new Error("toDataURL_not_available"));
            return;
          }
          toDataURLMethod((data: string) => {
            if (!data) {
              reject(new Error("empty_data"));
              return;
            }
            resolve(data.trim());
          });
        } catch (error) {
          reject(error);
        }
      });

    try {
      const raw = await getBase64();
      const isDataUrl = raw.startsWith("data:image");
      const cleanBase64 = isDataUrl ? raw.split(",")[1]?.replace(/\s+/g, "") ?? "" : raw.replace(/\s+/g, "");

      if (!cleanBase64) {
        throw new Error("invalid_base64");
      }

      // Create composite image with QR code and label text
      let finalImageBase64 = cleanBase64;

      if (Platform.OS === "web") {
        // Use HTML5 Canvas to composite QR code + text
        const doc = typeof document !== "undefined" ? document : null;
        if (!doc) {
          throw new Error("document_unavailable");
        }

        const canvas = doc.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("canvas_context_unavailable");
        }

        // Load QR code image
        const qrImage = new Image();
        await new Promise<void>((resolve, reject) => {
          qrImage.onload = () => resolve();
          qrImage.onerror = reject;
          qrImage.src = isDataUrl ? raw : `data:image/png;base64,${cleanBase64}`;
        });

        // Calculate dimensions
        const qrSize = 128;
        const padding = 16;
        const textHeight = labelText ? 24 : 0;
        const canvasWidth = qrSize + (padding * 2);
        const canvasHeight = qrSize + (padding * 2) + textHeight;

        canvas.width = canvasWidth;
        canvas.height = canvasHeight;

        // Fill white background
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        // Draw QR code centered at top
        const qrX = padding;
        const qrY = padding;
        ctx.drawImage(qrImage, qrX, qrY, qrSize, qrSize);

        // Draw label text below QR code if provided
        if (labelText) {
          ctx.fillStyle = colors.textPrimary || "#000000";
          ctx.font = "bold 16px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          const textX = canvasWidth / 2;
          const textY = qrSize + padding + 8;
          ctx.fillText(labelText, textX, textY);
        }

        // Convert canvas to base64
        finalImageBase64 = canvas.toDataURL("image/png").split(",")[1];
        const finalDataUrl = `data:image/png;base64,${finalImageBase64}`;

        // Download
        const link = doc.createElement("a");
        link.href = finalDataUrl;
        link.download = `infinet-qr-${Date.now()}.png`;
        doc.body.appendChild(link);
        link.click();
        doc.body.removeChild(link);
        return;
      }

      // For native platforms without text, save QR code directly
      const filePath = `${FileSystem.cacheDirectory}infinet-qr-${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(filePath, cleanBase64, {
        encoding: "base64"
      });

      let shared = false;
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(filePath, {
          dialogTitle: "Share QR Code",
          mimeType: "image/png"
        });
        shared = true;
      }

      if (!shared) {
        const permission = await MediaLibrary.requestPermissionsAsync();
        if (permission.status !== "granted" && (permission.status as string) !== "limited") {
          Alert.alert(
            "Permission needed",
            "Allow media access to save the QR code. Open settings now?",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Settings", onPress: () => Linking.openSettings() }
            ]
          );
          await FileSystem.deleteAsync(filePath, { idempotent: true }).catch(() => undefined);
          return;
        }

        await MediaLibrary.saveToLibraryAsync(filePath);
        Alert.alert("Saved", "QR code stored in your photo library.");
      }

      await FileSystem.deleteAsync(filePath, { idempotent: true }).catch(() => undefined);
    } catch (error) {
      if (__DEV__) {
        console.warn("QR download error", error);
      }
      Alert.alert("Download Failed", "Unable to save the QR code. Try again.");
    }
  };

  const handleFilePick = async () => {
    if (isWeb) {
      const doc = typeof document !== "undefined" ? document : null;
      if (!doc) {
        Alert.alert("File Converter", "Browser does not support file selection.");
        return;
      }
      const input = doc.createElement("input");
      input.type = "file";
      input.accept = ".txt,.md,.json,.csv,.html,text/plain,application/json,text/markdown,text/csv,text/html";
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          return;
        }
        
        // Check if file type is supported
        if (!isSupportedFileType(file.name)) {
          Alert.alert(
            "Unsupported File Type",
            `The file type "${getFileExtension(file.name).toUpperCase()}" is not supported for conversion.\n\nSupported formats:\n• Text: TXT, MD, JSON, CSV, HTML\n• Images: JPG, PNG, WEBP, GIF, BMP, TIFF\n• Documents: PDF, DOCX, DOC, XLSX, XLS, PPTX, PPT, ODT, ODS, ODP, RTF`,
            [{ text: "OK", onPress: () => {
              setFileToConvert(null);
              setFileNameInput("");
              setConversionMessage(null);
            }}]
          );
          return;
        }
        
        const reader = new FileReader();
        reader.onload = () => {
          setFileToConvert({
            name: file.name,
            uri: null,
            size: file.size,
            mimeType: file.type
          });
          setFileNameInput(stripExtension(file.name));
          setConversionMessage(null);
        };
        reader.onerror = () => {
          Alert.alert("File Converter", "Unable to read this file. Try a different one.");
        };
        reader.readAsText(file);
      };
      input.click();
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: false,
        type: "*/*",
        copyToCacheDirectory: true
      });

      // Recent versions return { canceled, assets }, older ones use { type: 'success' }
      if ("canceled" in result) {
        if (result.canceled || !result.assets?.length) {
          return;
        }
        const asset = result.assets[0];
        const name = asset?.name ?? "Selected File";
        
        // Check if file type is supported
        if (!isSupportedFileType(name)) {
          Alert.alert(
            "Unsupported File Type",
            `The file type "${getFileExtension(name).toUpperCase()}" is not supported for conversion.\n\nSupported formats:\n• Text: TXT, MD, JSON, CSV, HTML\n• Images: JPG, PNG, WEBP, GIF, BMP, TIFF\n• Documents: PDF, DOCX, DOC, XLSX, XLS, PPTX, PPT, ODT, ODS, ODP, RTF`,
            [{ text: "OK", onPress: () => {
              setFileToConvert(null);
              setFileNameInput("");
              setConversionMessage(null);
            }}]
          );
          return;
        }
        
        const uri = asset?.uri ?? null;
        setFileToConvert({
          name,
          uri,
          size: asset?.size ?? null,
          mimeType: asset?.mimeType ?? null
        });
        setFileNameInput(stripExtension(name));
        setConversionMessage(null);
        return;
      }

      if ((result as { type?: string }).type !== "success") {
        return;
      }

      const name = (result as { name?: string }).name ?? "Selected File";
      
      // Check if file type is supported
      if (!isSupportedFileType(name)) {
        Alert.alert(
          "Unsupported File Type",
          `The file type "${getFileExtension(name).toUpperCase()}" is not supported for conversion.\n\nSupported formats:\n• Text: TXT, MD, JSON, CSV, HTML\n• Images: JPG, PNG, WEBP, GIF, BMP, TIFF\n• Documents: PDF, DOCX, DOC, XLSX, XLS, PPTX, PPT, ODT, ODS, ODP, RTF`,
          [{ text: "OK", onPress: () => {
            setFileToConvert(null);
            setFileNameInput("");
            setConversionMessage(null);
          }}]
        );
        return;
      }
      
      const uri = (result as { uri?: string }).uri ?? null;
      setFileToConvert({
        name,
        uri,
        size: (result as { size?: number | null }).size ?? null,
        mimeType: (result as { mimeType?: string | null }).mimeType ?? null
      });
      setFileNameInput(stripExtension(name));
      setConversionMessage(null);
    } catch (error) {
      Alert.alert("File Converter", "Unable to access files on this device.");
      if (__DEV__) {
        console.warn("File pick failed", error);
      }
    }
  };

  const handleFileConvert = async () => {
    if (!fileToConvert) {
      Alert.alert("File Converter", "Please select a file first to convert.");
      return;
    }

    setIsConverting(true);
    setConversionMessage(null);
    setConversionProgress(0);
    setConversionResult(null);

    // Use filename input if provided, otherwise use base name from original file
    const baseNameSource = fileNameInput.trim() || stripExtension(fileToConvert?.name ?? "converted");
    const baseName = baseNameSource || "converted";
    // Always use the target format extension
    const outputExtension = targetFormat.toLowerCase();
    const outputFileName = `${baseName}.${outputExtension}`;
    const mimeType = getMimeTypeForFormat(targetFormat);

    // Progress simulation function
    const updateProgress = (progress: number) => {
      setConversionProgress(Math.min(100, Math.max(0, progress)));
    };

    // Start progress simulation - smooth animation
    // Initialize progress to 1% so bar is visible immediately
    setConversionProgress(1);
    
    let progressInterval: NodeJS.Timeout | null = setInterval(() => {
      setConversionProgress((prev) => {
        if (prev >= 85) return prev; // Don't go above 85% until conversion completes
        // Smooth increment: 0.5-2% per interval
        return prev + 0.5 + Math.random() * 1.5;
      });
    }, 200);

    const clearProgressInterval = () => {
      if (progressInterval) {
        clearInterval(progressInterval);
        progressInterval = null;
      }
    };

    try {
      // All conversions now use backend
      if (!CONVERTER_SERVICE_URL) {
        clearProgressInterval();
        Alert.alert(
          "File Converter",
          "File conversion requires a backend service. Please configure the converter service URL."
        );
        setIsConverting(false);
        setConversionProgress(0);
        return;
      }

      if (!fileToConvert) {
        clearProgressInterval();
        Alert.alert(
          "File Converter",
          "Please select a file for conversion."
        );
        setIsConverting(false);
        setConversionProgress(0);
        return;
      }

      updateProgress(5); // File selected

      // Prepare file for upload
      let fileForUpload: File | { uri: string; name: string; type: string };

      if (Platform.OS === "web" && fileToConvert.uri) {
        // Web: fetch and create File object
        updateProgress(10);
        const response = await fetch(fileToConvert.uri);
        const blob = await response.blob();
        fileForUpload = new File([blob], fileToConvert.name, { type: fileToConvert.mimeType || "application/octet-stream" });
        updateProgress(15);
      } else if (fileToConvert.uri) {
        // Native: use URI directly (FormData in React Native handles file:// URIs)
        updateProgress(10);
        fileForUpload = {
          uri: fileToConvert.uri,
          name: fileToConvert.name,
          type: fileToConvert.mimeType || "application/octet-stream"
        };
        updateProgress(15);
      } else {
        clearProgressInterval();
        throw new Error("No file available for conversion");
      }

      updateProgress(25); // File prepared, starting upload

      // Call backend API with progress updates
      // Simulate upload progress while waiting
      const uploadSimulator = setInterval(() => {
        setConversionProgress((prev) => {
          if (prev < 60) return Math.min(60, prev + 0.5);
          return prev;
        });
      }, 400);
      
      const result = await api.convertFile(token, fileForUpload, targetFormat.toLowerCase(), CONVERTER_SERVICE_URL);
      
      clearInterval(uploadSimulator);
      clearProgressInterval();
      updateProgress(90); // Conversion complete

      // Decode base64 response
      const base64Data = result.data;

      // Save/download the converted file
      if (Platform.OS === "web") {
        const doc = typeof document !== "undefined" ? document : null;
        if (doc) {
          // Decode base64 for web
          const fileBuffer = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
          const blob = new Blob([fileBuffer], { type: result.mimeType || mimeType });
          const url = URL.createObjectURL(blob);
          const link = doc.createElement("a");
          link.href = url;
          // Always use our generated filename with correct extension
          link.download = outputFileName;
          doc.body.appendChild(link);
          link.click();
          doc.body.removeChild(link);
          URL.revokeObjectURL(url);
          updateProgress(100);
          setConversionMessage(`Downloaded ${outputFileName}`);
        }
      } else {
        // Native: save to file system
        updateProgress(97);
        // Always use our generated filename with correct extension matching the target format
        // Ensure extension matches target format exactly
        const targetExt = targetFormat.toLowerCase();
        const baseName = outputFileName.includes('.') 
          ? outputFileName.substring(0, outputFileName.lastIndexOf('.'))
          : outputFileName;
        const finalFileName = `${baseName}.${targetExt}`;
        const outputPath = `${FileSystem.cacheDirectory}${finalFileName}`;
        
        await FileSystem.writeAsStringAsync(outputPath, base64Data, { encoding: "base64" });
        updateProgress(98);

        let shared = false;
        if (await Sharing.isAvailableAsync()) {
          // Share with explicit filename to ensure correct extension
          await Sharing.shareAsync(outputPath, {
            dialogTitle: `Share ${finalFileName}`,
            mimeType: result.mimeType || mimeType,
            UTI: Platform.OS === 'ios' ? getMimeTypeForFormat(targetFormat) : undefined
          });
          shared = true;
        }

        if (!shared) {
          const permission = await MediaLibrary.requestPermissionsAsync();
          if (permission.status !== "granted" && (permission.status as string) !== "limited") {
            Alert.alert(
              "Permission needed",
              "Allow media access so we can store the converted file."
            );
            await FileSystem.deleteAsync(outputPath, { idempotent: true }).catch(() => undefined);
            setIsConverting(false);
            return;
          }
          // For images, ensure we use the correct filename with extension
          const asset = await MediaLibrary.createAssetAsync(outputPath).catch(() => null);
          if (asset) {
            await MediaLibrary.createAlbumAsync("InfiNet Files", asset, false).catch(() => undefined);
            Alert.alert("Saved", `Converted file stored in your library as ${finalFileName}.`);
          } else {
            Alert.alert("File Converter", `File saved to your device cache as ${finalFileName}.`);
          }
        }

        // Store result for download button instead of deleting immediately
        const fileInfo = await FileSystem.getInfoAsync(outputPath);
        const fileSize = fileInfo.exists && fileInfo.size ? fileInfo.size : undefined;
        setConversionResult({
          uri: outputPath,
          fileName: finalFileName,
          size: typeof fileSize === 'number' ? fileSize : undefined
        });
        updateProgress(100);
        setConversionMessage(`Converted ${finalFileName}`);
      }

      // Clear progress after a moment
      setTimeout(() => {
        setConversionProgress(0);
      }, 1000);

      appendToolHistory({
        id: Date.now().toString(),
        tool: "File Converter",
        input: { file: fileToConvert?.name ?? "Manual Content", target: targetFormat },
        output: { file: outputFileName },
        summary: `File Converter · ${targetFormat} version of ${fileToConvert?.name ?? "manual content"}`,
        timestamp: new Date().toISOString()
      }).catch(() => undefined);
    } catch (error) {
      clearProgressInterval();
      if (__DEV__) {
        console.warn("File conversion failed", error);
      }
      let errorMessage = error instanceof Error ? error.message : "Unable to convert this file. Try a different format.";
      
      // Parse and simplify PDF conversion errors
      if (errorMessage.includes("PDF to DOCX") || errorMessage.includes("PDF to DOC")) {
        if (errorMessage.includes("no export filter") || errorMessage.includes("cannot convert")) {
          errorMessage = 
            "This PDF cannot be converted to DOCX/DOC.\n\n" +
            "Common reasons:\n" +
            "• Scanned or image-based PDF\n" +
            "• Complex layout or embedded images\n" +
            "• Password-protected PDF\n\n" +
            "Try:\n" +
            "• Use a text-based PDF (where you can select text)\n" +
            "• Convert PDF → PNG/JPG first, then to DOCX\n" +
            "• Use OCR software for scanned PDFs";
        }
      }
      
      Alert.alert("File Converter", errorMessage);
      setConversionProgress(0);
    } finally {
      setIsConverting(false);
    }
  };

  const renderPills = (
    label: string,
    options: string[],
    selected: string,
    onSelect: (option: string) => void,
    hint?: string
  ) => (
    <View style={styles.pillBlock}>
      <Text style={styles.pillLabel}>{label}</Text>
      {hint ? <Text style={styles.pillHint}>{hint}</Text> : null}
      <View style={styles.pillGroup}>
        {options.map((option) => {
          const isActive = selected === option;
          return (
            <TouchableOpacity
              key={option}
              style={[styles.pill, isActive ? styles.pillActive : null]}
              onPress={() => onSelect(option)}
            >
              <Text style={[styles.pillText, isActive ? styles.pillTextActive : null]}>{option}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const handleSeoPreview = async () => {
    if (!seoTitle.trim() || !seoDescription.trim() || !seoUrl.trim()) {
      Alert.alert("SEO Preview", "Fill in the title, description, and URL to generate a preview.");
      return;
    }
    if (!isValidUrl(seoUrl.trim())) {
      Alert.alert("SEO Preview", "Enter a valid URL (including http/https).");
      return;
    }
    setIsPreviewing(true);
    try {
      const preview = await generateSeoPreview({ title: seoTitle, description: seoDescription, url: seoUrl });
      const rankMathScore = calculateRankMathScore({ title: seoTitle, description: seoDescription, url: seoUrl });
      if (preview) {
        setSeoPreview({ ...preview, score: rankMathScore });
      } else {
        setSeoPreview({ title: seoTitle, description: seoDescription, url: seoUrl, score: rankMathScore });
      }
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleBusinessNames = async () => {
    if (!businessNameKeywords.trim()) {
      Alert.alert("Business Name Generator", "Add keywords to generate name ideas.");
      return;
    }
    setIsGeneratingNames(true);
    try {
      const names = await generateBusinessNames(businessNameKeywords);
      setBusinessNames(names);
    } finally {
      setIsGeneratingNames(false);
    }
  };

  const handleColorPalette = async () => {
    if (!colorBase.trim()) {
      Alert.alert("Palette Color Mixer", "Enter a base color (hex code or name).");
      return;
    }
    setIsGeneratingPalette(true);
    try {
      setColorPalette(null); // Clear previous palette first
      const palette = await generateColorPalette(colorBase.trim());
      if (palette) {
        setColorPalette(palette);
      }
    } finally {
      setIsGeneratingPalette(false);
    }
  };

  const handleShortenUrl = async () => {
    if (!urlToShorten.trim()) {
      Alert.alert("URL Shortener", "Enter a URL to shorten.");
      return;
    }
    if (!isValidUrl(urlToShorten.trim())) {
      Alert.alert("URL Shortener", "Enter a valid URL (including http/https).");
      return;
    }
    setIsShorteningUrl(true);
    try {
      const result = await shortenUrl({ url: urlToShorten, customSlug: customSlug || undefined });
      if (result) {
        setShortUrl(result);
      }
    } finally {
      setIsShorteningUrl(false);
    }
  };

  const handleUtmGenerate = async () => {
    if (!utmUrl.trim() || !utmSource.trim() || !utmMedium.trim() || !utmCampaign.trim()) {
      Alert.alert("UTM Generator", "Fill in URL, Source, Medium, and Campaign fields.");
      return;
    }
    if (!isValidUrl(utmUrl.trim())) {
      Alert.alert("UTM Generator", "Enter a valid URL (including http/https).");
      return;
    }
    setIsGeneratingUtm(true);
    try {
      const result = await generateUtmUrl({
        url: utmUrl,
        source: utmSource,
        medium: utmMedium,
        campaign: utmCampaign,
        term: utmTerm || undefined,
        content: utmContent || undefined
      });
      setUtmResult(result || null);
    } finally {
      setIsGeneratingUtm(false);
    }
  };

  const handleSpeedTest = async () => {
    const trimmedUrl = speedUrl.trim();
    if (!trimmedUrl) {
      Alert.alert("Speed Test", "Enter a URL to analyze.");
      return;
    }
    if (!isValidUrl(trimmedUrl)) {
      Alert.alert("Speed Test", "Enter a valid URL (including http/https).");
      return;
    }

    // Normalize the URL to lowercase protocol
    const normalizedUrl = trimmedUrl.replace(/^(https?):\/\//i, (match) => match.toLowerCase());

    const cacheKey = normalizedUrl.toLowerCase();
    const cached = speedCacheRef.current[cacheKey];
    if (cached) {
      setSpeedMetrics(cached);
      return;
    }

    setIsAnalyzing(true);
    try {
      const metrics = await runSpeedTest(normalizedUrl);
      if (metrics) {
        speedCacheRef.current[cacheKey] = metrics;
      }
      setSpeedMetrics(metrics);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleWhoisLookup = async () => {
    if (!whoisDomain.trim()) {
      Alert.alert("WHOIS Lookup", "Enter a domain to lookup.");
      return;
    }
    if (!isValidDomain(whoisDomain.trim())) {
      Alert.alert("WHOIS Lookup", "Enter a valid domain (e.g. infinet.services).");
      return;
    }
    setIsLookingUpWhois(true);
    try {
      const result = await runWhoisLookup(whoisDomain.trim());
      setWhoisResult(result);
    } finally {
      setIsLookingUpWhois(false);
    }
  };

  const handleIpLookup = async () => {
    if (!ipAddress.trim()) {
      Alert.alert("IP Address Lookup", "Enter an IP address to lookup.");
      return;
    }
    const ipRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    if (!ipRegex.test(ipAddress.trim())) {
      Alert.alert("IP Address Lookup", "Enter a valid IP address (e.g. 8.8.8.8).");
      return;
    }
    setIsLookingUpIp(true);
    try {
      const result = await api.ipLookup(token, ipAddress.trim());
      if (result.ok && result.data) {
        setIpResult(result.data);
        // Add record to tool history if API returned one
        if (result.data.record) {
          await appendToolHistory(result.data.record);
        }
      } else {
        Alert.alert("IP Lookup Failed", result.message || "Unable to lookup IP address.");
      }
    } catch (error) {
      Alert.alert("IP Lookup Error", error instanceof Error ? error.message : "Failed to lookup IP address.");
    } finally {
      setIsLookingUpIp(false);
    }
  };

  const handleImagePickForResize = async () => {
    try {
      // Request permission to access media library
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission needed", "Please grant access to your photo library to select images.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 1,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        setImageToResize({
          name: asset.fileName || `image-${Date.now()}.jpg`,
          uri: asset.uri,
          size: asset.fileSize || null,
          mimeType: asset.type || "image/jpeg",
        });
        setResizeResult(null);
      }
    } catch (error) {
      Alert.alert("Image Selection Error", "Unable to select image. Try again.");
    }
  };

  const handleImageResize = async () => {
    if (!imageToResize || !imageToResize.uri) {
      Alert.alert("Image Resizer", "Please select an image first.");
      return;
    }
    if (!resizeWidth.trim() && !resizeHeight.trim()) {
      Alert.alert("Image Resizer", "Enter at least width or height.");
      return;
    }
    const width = resizeWidth.trim() ? parseInt(resizeWidth.trim(), 10) : undefined;
    const height = resizeHeight.trim() ? parseInt(resizeHeight.trim(), 10) : undefined;
    if (width && (isNaN(width) || width <= 0)) {
      Alert.alert("Image Resizer", "Width must be a positive number.");
      return;
    }
    if (height && (isNaN(height) || height <= 0)) {
      Alert.alert("Image Resizer", "Height must be a positive number.");
      return;
    }
    const quality = parseInt(compressionQuality, 10);
    if (isNaN(quality) || quality < 1 || quality > 100) {
      Alert.alert("Image Resizer", "Compression quality must be between 1 and 100.");
      return;
    }
    setIsResizing(true);
    try {
      // Prepare resize actions
      const actions = [];
      
      if (width && height) {
        // Both width and height specified
        if (maintainAspectRatio) {
          // Maintain aspect ratio - resize to fit within dimensions
          actions.push({ resize: { width, height } });
        } else {
          // Exact dimensions
          actions.push({ resize: { width, height } });
        }
      } else if (width) {
        // Only width specified
        actions.push({ resize: { width } });
      } else if (height) {
        // Only height specified
        actions.push({ resize: { height } });
      }

      // Convert quality from 1-100 to 0-1 for ImageManipulator
      const compressValue = quality / 100;

      // Resize and compress the image
      const manipulatedImage = await ImageManipulator.manipulateAsync(
        imageToResize.uri,
        actions,
        { 
          compress: compressValue, 
          format: ImageManipulator.SaveFormat.JPEG 
        }
      );

      // Get original file size
      const originalSize = imageToResize.size || 0;
      
      // Get the resized image file size
      const resizedFileInfo = await FileSystem.getInfoAsync(manipulatedImage.uri);
      let newSize = originalSize;
      if (resizedFileInfo.exists && 'size' in resizedFileInfo) {
        newSize = resizedFileInfo.size;
      } else {
        // Fallback: read file to get size
        try {
          const base64Data = await FileSystem.readAsStringAsync(manipulatedImage.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          newSize = base64Data.length * 0.75; // Approximate size (base64 is ~33% larger)
        } catch (error) {
          if (__DEV__) {
            console.warn("Could not determine resized file size:", error);
          }
        }
      }

      // Generate output filename
      const baseName = imageToResize.name ? imageToResize.name.replace(/\.[^/.]+$/, "") : "resized-image";
      const fileName = `${baseName}-${width || "auto"}x${height || "auto"}.jpg`;
      const outputPath = `${FileSystem.cacheDirectory}${fileName}`;

      // Copy the manipulated image to a new file with the correct name
      const base64Data = await FileSystem.readAsStringAsync(manipulatedImage.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await FileSystem.writeAsStringAsync(outputPath, base64Data, {
        encoding: FileSystem.EncodingType.Base64,
      });

      setResizeResult({
        uri: outputPath,
        size: newSize,
        originalSize: originalSize
      });

      // Save to history
      try {
        const response = await api.resizeImage(token, {
          imageUri: imageToResize.uri,
          width,
          height,
          maintainAspectRatio,
          quality,
        });
        // Add record to tool history if API returned one
        if (response.ok && response.data?.record) {
          await appendToolHistory(response.data.record);
        }
      } catch (error) {
        // History save failed, but image was resized successfully
        if (__DEV__) {
          console.warn("Failed to save resize to history:", error);
        }
      }
    } catch (error) {
      Alert.alert("Resize Error", error instanceof Error ? error.message : "Failed to resize image.");
    } finally {
      setIsResizing(false);
    }
  };

  const handleImagePickForFavicon = async () => {
    try {
      // Request permission to access media library
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission needed", "Please grant access to your photo library to select images.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 1,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        setImageForFavicon({
          name: asset.fileName || `image-${Date.now()}.jpg`,
          uri: asset.uri,
          size: asset.fileSize || null,
          mimeType: asset.type || "image/jpeg",
        });
        setFaviconResult(null);
      }
    } catch (error) {
      Alert.alert("Image Selection Error", "Unable to select image. Try again.");
    }
  };

  const handleFaviconGenerate = async () => {
    if (!imageForFavicon || !imageForFavicon.uri) {
      Alert.alert("Favicon Generator", "Please select an image first.");
      return;
    }
    setIsGeneratingFavicon(true);
    try {
      // Generate favicon sizes: 48x48 (ICO), 32x32 (PNG), 96x96 (PNG), 180x180 (PNG - Apple touch icon), 152x152 (PNG), 192x192 (PNG), 512x512 (PNG)
      const sizes = [
        { size: "48x48", width: 48, height: 48, format: "ico", fileName: "favicon.ico" },
        { size: "32x32", width: 32, height: 32, format: "png" },
        { size: "96x96", width: 96, height: 96, format: "png" },
        { size: "180x180", width: 180, height: 180, format: "png" },
        { size: "152x152", width: 152, height: 152, format: "png" },
        { size: "192x192", width: 192, height: 192, format: "png" },
        { size: "512x512", width: 512, height: 512, format: "png" }
      ];

      const generatedFavicons = [];

      for (const faviconSize of sizes) {
        try {
          // Resize the image to the favicon size
          const manipulatedImage = await ImageManipulator.manipulateAsync(
            imageForFavicon.uri,
            [{ resize: { width: faviconSize.width, height: faviconSize.height } }],
            { compress: 1, format: ImageManipulator.SaveFormat.PNG }
          );

          // Generate filename - use custom fileName if provided, otherwise generate one
          let fileName: string;
          if ((faviconSize as { fileName?: string }).fileName) {
            fileName = (faviconSize as { fileName?: string }).fileName!;
          } else {
            const baseName = imageForFavicon.name ? imageForFavicon.name.replace(/\.[^/.]+$/, "") : "favicon";
            fileName = `${baseName}-${faviconSize.size}.${faviconSize.format}`;
          }
          const outputPath = `${FileSystem.cacheDirectory}${fileName}`;

          // Copy the manipulated image to a new file with the correct name
          const base64Data = await FileSystem.readAsStringAsync(manipulatedImage.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          await FileSystem.writeAsStringAsync(outputPath, base64Data, {
            encoding: FileSystem.EncodingType.Base64,
          });

          generatedFavicons.push({
            size: faviconSize.size,
            uri: outputPath,
            format: faviconSize.format,
            fileName: fileName
          });
        } catch (error) {
          if (__DEV__) {
            console.error(`Error generating ${faviconSize.size} favicon:`, error);
          }
        }
      }

      if (generatedFavicons.length > 0) {
        setFaviconResult(generatedFavicons);
        
        // Save to history
        try {
          const response = await api.generateFavicon(token, {
            imageUri: imageForFavicon.uri,
          });
          // Add record to tool history if API returned one
          if (response.ok && response.data?.record) {
            await appendToolHistory(response.data.record);
          }
        } catch (error) {
          // History save failed, but favicons were generated successfully
          if (__DEV__) {
            console.warn("Failed to save favicon generation to history:", error);
          }
        }
      } else {
        Alert.alert("Favicon Generation Failed", "Unable to generate favicons. Please try again.");
      }
    } catch (error) {
      Alert.alert("Favicon Error", error instanceof Error ? error.message : "Failed to generate favicon.");
    } finally {
      setIsGeneratingFavicon(false);
    }
  };

  const placeholderColor = `${colors.textSecondary}80`;

  const styles = useMemo(() => StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background
    },
    content: {
      padding: spacing.lg,
      paddingBottom: spacing.lg + 100
    },
    title: {
      fontSize: 24,
      fontWeight: "700",
      color: colors.textPrimary
    },
    subtitle: {
      color: colors.textSecondary,
      marginBottom: spacing.lg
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
    multilineInput: {
      minHeight: 80,
      textAlignVertical: "top"
    },
    buttonDisabled: {
      opacity: 0.6
    },
    primaryButton: {
      backgroundColor: colors.electricBlue,
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: spacing.sm,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 5 },
      shadowOpacity: 0.35,
      shadowRadius: 8,
      elevation: 6
    },
    primaryButtonLabel: {
      color: isDark ? "#000000" : colors.textPrimary,
      fontWeight: "700",
      fontSize: 16,
      textAlign: "center",
      lineHeight: 20
    },
    toolOutput: {
      marginTop: spacing.xs,
      color: colors.textPrimary,
      fontWeight: "600"
    },
    toolOutputSmall: {
      color: colors.textSecondary,
      fontSize: 12
    },
    qrPreview: {
      alignItems: "center",
      marginTop: spacing.sm
    },
    qrCanvas: {
      alignItems: "center",
      backgroundColor: colors.surface,
      padding: 16,
      borderRadius: 8
    },
    qrLabel: {
      marginTop: spacing.xs,
      color: colors.textPrimary,
      fontWeight: "600"
    },
    qrDownloadButton: {
      marginTop: spacing.sm,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: `${colors.electricBlue}40`,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: spacing.xs,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.3,
      shadowRadius: 6,
      elevation: 5
    },
    copyButton: {
      marginTop: spacing.sm,
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      backgroundColor: `${colors.electricBlue}20`,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 3
    },
    copyButtonLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textPrimary
    },
    resultCard: {
      marginTop: spacing.md,
      padding: spacing.md,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.electricBlue,
      backgroundColor: colors.surface,
      color: colors.textPrimary
    },
    resultCardTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    resultCardContent: {
      color: colors.textPrimary
    },
    domainStatus: {
      marginTop: spacing.sm,
      fontSize: 14,
      fontWeight: "600"
    },
    urlResult: {
      marginTop: spacing.sm,
      padding: spacing.md,
      backgroundColor: `${colors.electricBlue}20`,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.electricBlue
    },
    urlResultLabel: {
      fontSize: 12,
      color: colors.textSecondary,
      marginBottom: spacing.xs
    },
    urlResultValue: {
      fontSize: 14,
      color: colors.textPrimary,
      fontWeight: "600"
    },
    seoPreviewCard: {
      marginTop: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      overflow: "hidden"
    },
    seoPreviewHeader: {
      backgroundColor: colors.surface,
      padding: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border
    },
    seoPreviewTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    seoPreviewUrl: {
      fontSize: 12,
      color: colors.electricBlue,
      marginBottom: spacing.xs
    },
    seoPreviewDescription: {
      fontSize: 13,
      color: colors.textSecondary
    },
    businessNameCard: {
      marginTop: spacing.sm,
      padding: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: `${colors.electricGreen}30`
    },
    businessNameText: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary
    },
    businessNameCategory: {
      marginTop: spacing.xs,
      fontSize: 12,
      color: colors.electricBlue
    },
    colorPaletteContainer: {
      marginTop: spacing.md
    },
    colorSwatch: {
      width: "100%",
      height: 60,
      borderRadius: radius.sm,
      marginBottom: spacing.xs,
      alignItems: "center",
      justifyContent: "center"
    },
    colorSwatchLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "600"
    },
    brandingSwatch: {
      width: 80,
      height: 80,
      borderRadius: radius.sm,
      marginRight: spacing.sm,
      alignItems: "center",
      justifyContent: "center"
    },
    brandingSwatchLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      textAlign: "center"
    },
    historyRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border
    },
    historyRowContent: {
      flex: 1,
      marginLeft: spacing.md
    },
    historyRowTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textPrimary
    },
    historyRowMeta: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: spacing.xs
    },
    emptyHistoryText: {
      textAlign: "center",
      color: colors.textSecondary,
      marginTop: spacing.lg
    },
    imagePreview: {
      width: "100%",
      height: 200,
      borderRadius: radius.md,
      marginTop: spacing.sm,
      resizeMode: "contain"
    },
    imageResizeOptions: {
      marginTop: spacing.md,
      padding: spacing.md,
      backgroundColor: `${colors.electricBlue}20`,
      borderRadius: radius.md
    },
    imageResizeOptionRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: spacing.sm
    },
    imageResizeOptionLabel: {
      flex: 1,
      color: colors.textPrimary,
      fontSize: 14
    },
    faviconGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginTop: spacing.md,
      gap: spacing.sm
    },
    faviconItem: {
      width: "30%",
      alignItems: "center"
    },
    faviconPreview: {
      width: 64,
      height: 64,
      borderRadius: radius.sm,
      marginBottom: spacing.xs
    },
    faviconSize: {
      fontSize: 11,
      color: colors.textSecondary
    },
    brandingName: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.textPrimary,
      marginBottom: spacing.xs
    },
    brandingPaletteItem: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: spacing.sm,
      gap: spacing.sm
    },
    brandingMoodLabel: {
      fontWeight: "700",
      color: colors.textSecondary
    },
    brandingCountRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.sm,
      marginBottom: spacing.sm,
      justifyContent: "center"
    },
    brandingCountButton: {
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm + 10,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface
    },
    brandingCountButtonActive: {
      borderColor: colors.electricBlue,
      backgroundColor: `${colors.electricBlue}20`
    },
    brandingCountLabel: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: "600"
    },
    brandingCountLabelActive: {
      color: colors.textPrimary
    },
    seoCard: {
      marginTop: spacing.sm,
      padding: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border
    },
    seoTitle: {
      color: isDark ? "#8AB4F8" : "#1a0dab",
      fontWeight: "700"
    },
    seoUrl: {
      color: isDark ? "#81C995" : "#006621",
      marginVertical: spacing.xs
    },
    seoDescription: {
      color: isDark ? colors.textSecondary : "#545454"
    },
    seoScore: {
      marginTop: spacing.xs,
      color: colors.textSecondary,
      fontSize: 12
    },
    metricsRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.md,
      marginTop: spacing.sm
    },
    metricCard: {
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F1FBFF",
      borderRadius: radius.md,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: `${colors.electricBlue}40`,
      minWidth: 120
    },
    metricLabel: {
      color: colors.textSecondary,
      fontSize: 12
    },
    metricValue: {
      color: colors.textPrimary,
      fontWeight: "700",
      fontSize: 16
    },
    historyCard: {
      marginTop: spacing.lg,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: `${colors.electricBlue}30`,
      padding: spacing.lg,
      marginBottom: spacing.xl
    },
    historyScroll: {
      maxHeight: 260,
      marginTop: spacing.sm
    },
    emptyText: {
      textAlign: "center",
      color: colors.textSecondary
    },
    toggleRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.sm,
      marginBottom: spacing.sm,
      justifyContent: "center"
    },
    toggleButton: {
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface
    },
    toggleButtonActive: {
      borderColor: colors.electricBlue,
      backgroundColor: `${colors.electricBlue}20`
    },
    toggleLabel: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: "600"
    },
    toggleLabelActive: {
      color: colors.textPrimary
    },
    pillBlock: {
      marginBottom: spacing.sm
    },
    pillLabel: {
      color: colors.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      marginBottom: spacing.xs
    },
    pillHint: {
      color: colors.textSecondary,
      fontSize: 12,
      marginBottom: spacing.xs
    },
    pillGroup: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.xs
    },
    pill: {
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 3
    },
    pillActive: {
      borderColor: colors.electricBlue,
      backgroundColor: `${colors.electricBlue}20`,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.2,
      shadowRadius: 6,
      elevation: 4
    },
    pillText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "600"
    },
    pillTextActive: {
      color: colors.textPrimary
    },
    filePickButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignSelf: "flex-start",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.25,
      shadowRadius: 5,
      elevation: 4
    },
    filePickLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textPrimary
    },
    fileHint: {
      marginTop: spacing.sm,
      color: colors.textSecondary,
      fontSize: 12
    },
    fileMeta: {
      alignSelf: "stretch",
      marginTop: spacing.sm,
      gap: spacing.xs
    },
    fileMetaName: {
      fontWeight: "600",
      color: colors.textPrimary
    },
    fileMetaDetail: {
      fontSize: 12,
      color: colors.textSecondary
    },
    fileFieldLabel: {
      marginTop: spacing.md,
      marginBottom: spacing.xs,
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: "600"
    },
    progressContainer: {
      marginTop: spacing.md,
      marginBottom: spacing.sm
    },
    progressBarContainer: {
      height: 8,
      backgroundColor: colors.border,
      borderRadius: radius.sm,
      overflow: "hidden",
      marginBottom: spacing.xs
    },
    progressBar: {
      height: "100%",
      backgroundColor: colors.electricBlue,
      borderRadius: radius.sm
    },
    progressText: {
      fontSize: 12,
      color: colors.textSecondary,
      textAlign: "center",
      fontWeight: "600"
    },
    fileConvertButton: {
      marginTop: spacing.md,
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.xs,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: `${colors.electricBlue}20`
    },
    fileConvertButtonDisabled: {
      opacity: 0.6
    },
    fileConvertLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textPrimary
    },
    qrDownloadLabel: {
      color: colors.textPrimary,
      fontWeight: "600"
    }
  }), [colors, isDark]);

  return (
    <ScrollView
      ref={scrollViewRef}
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>InfiNet Web Tools</Text>
      <Text style={styles.subtitle}>Fast utilities to support automation and growth</Text>

      <FormCard title="Domain Availability" description="Check if your next brand domain is ready">
        <TextInput
          key={user?.email || 'anonymous'}
          style={styles.input}
          placeholder="e.g. Infinet.services"
          placeholderTextColor={placeholderColor}
          value={domain}
          onChangeText={setDomain}
          autoCapitalize="words"
          autoCorrect={false}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isCheckingDomain && styles.buttonDisabled]} 
          onPress={handleDomainCheck}
          disabled={isCheckingDomain}
        >
          <Text style={styles.primaryButtonLabel}>
            {isCheckingDomain ? "Checking..." : "Check Domain"}
          </Text>
        </TouchableOpacity>
        {domainStatus ? (
          <Text style={styles.toolOutput}>
            Domain status:{" "}
            <Text style={{
              color: domainStatus.toLowerCase() === "taken" ? "#FF6B00" : 
                     domainStatus.toLowerCase() === "available" ? "#00EB00" : 
                     colors.textPrimary,
              fontWeight: "700"
            }}>
              {domainStatus.toUpperCase()}
            </Text>
          </Text>
        ) : null}
      </FormCard>

      <View ref={urlShortenerRef}>
        <FormCard
          title="URL Shortener"
          description="Shorten long URLs with custom slugs and QR code integration"
        >
        <TextInput
          key={`url-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. https://infinet.services/very/long/url"
          placeholderTextColor={placeholderColor}
          autoCapitalize="none"
          value={urlToShorten}
          onChangeText={setUrlToShorten}
        />
        <TextInput
          key={`slug-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Custom slug (optional)"
          placeholderTextColor={placeholderColor}
          value={customSlug}
          onChangeText={setCustomSlug}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isShorteningUrl && styles.buttonDisabled]} 
          onPress={handleShortenUrl}
          disabled={isShorteningUrl}
        >
          <Text style={styles.primaryButtonLabel}>
            {isShorteningUrl ? "Shortening..." : "Shorten URL"}
          </Text>
        </TouchableOpacity>
        {shortUrl ? (
          <View style={styles.resultCard}>
            <Text style={styles.brandingName}>Short URL:</Text>
            <Text style={styles.toolOutput}>{shortUrl.shortUrl}</Text>
            <View style={{ alignItems: "center", marginTop: spacing.xs }}>
              <TouchableOpacity
                style={[styles.copyButton, { marginTop: 0, alignSelf: "center" }]}
                onPress={async () => {
                  try {
                    await Clipboard.setStringAsync(shortUrl.shortUrl);
                    Alert.alert("Copied", "Short URL copied to clipboard.");
                  } catch (error) {
                    Alert.alert("Copy Failed", "Unable to copy URL. Try again.");
                  }
                }}
              >
                <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
                <Text style={styles.copyButtonLabel}>Copy URL</Text>
              </TouchableOpacity>
            </View>
            {shortUrl.qrCode ? (
              <>
          <View style={styles.qrPreview}>
                  <QRCode
                    value={shortUrl.shortUrl}
                    size={128}
                  backgroundColor={colors.surface}
                  color={colors.textPrimary}
                    getRef={(ref) => {
                      if (ref) {
                        shortUrlQrRef.current = ref;
                      }
                    }}
                  />
                </View>
                <View style={{ alignItems: "center", marginTop: spacing.sm }}>
                <TouchableOpacity style={[styles.qrDownloadButton, { backgroundColor: colors.electricGreen, borderWidth: 0 }]} onPress={handleShortUrlQrDownload}>
                  <Ionicons name="download-outline" size={16} color={isDark ? "#000000" : colors.textPrimary} />
                  <Text style={[styles.qrDownloadLabel, { color: isDark ? "#000000" : colors.textPrimary }]}>Download</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={speedTestRef}>
        <FormCard
          title="Speed Test"
        description="Test real website performance with live metrics and Lighthouse-inspired scores"
      >
        <TextInput
          key={`speed-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. https://infinet.services"
          placeholderTextColor={placeholderColor}
          value={speedUrl}
          onChangeText={setSpeedUrl}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isAnalyzing && styles.buttonDisabled]} 
          onPress={handleSpeedTest}
          disabled={isAnalyzing}
        >
          <Text style={styles.primaryButtonLabel}>
            {isAnalyzing ? "Analyzing..." : "Analyze"}
          </Text>
        </TouchableOpacity>
        {speedMetrics ? (
          <View>
            {/* Other Metrics */}
            <View style={styles.metricsRow}>
              {Object.entries(speedMetrics).map(([key, value]) => {
                // Skip score boxes and securityDetails as they're displayed/handled separately
                if (key === 'securityScore' || key === 'performance' || key === 'accessibility' || key === 'status' || key === 'securityDetails') {
                  return null;
                }
                
                // Format resources object properly
                if (key === 'resources' && typeof value === 'object' && value !== null) {
                  const resources = value as { scripts?: number; images?: number; links?: number };
                  const formatted = `Scripts: ${resources.scripts ?? 0}, Images: ${resources.images ?? 0}, Links: ${resources.links ?? 0}`;
                  return (
                    <View key={key} style={styles.metricCard}>
                      <Text style={styles.metricLabel}>{key}</Text>
                      <Text style={styles.metricValue}>{formatted}</Text>
                    </View>
                  );
                }
                return (
                  <View key={key} style={styles.metricCard}>
                    <Text style={styles.metricLabel}>{key}</Text>
                    <Text style={styles.metricValue}>{String(value)}</Text>
                  </View>
                );
              })}
            </View>
            
            {/* Score Boxes - Security, Performance, Accessibility, Status */}
            {(speedMetrics.securityScore !== undefined || speedMetrics.performance !== undefined || speedMetrics.accessibility !== undefined || speedMetrics.status) ? (
              <View style={[styles.metricsRow, { marginTop: spacing.md }]}>
                {speedMetrics.securityScore !== undefined && (
                  <View style={styles.metricCard}>
                    <Text style={styles.metricLabel}>Security</Text>
                    <Text style={[styles.metricValue, { 
                      color: (speedMetrics.securityScore as number) >= 85 ? '#00EB00' : 
                             (speedMetrics.securityScore as number) >= 50 ? '#FFA500' : '#FF0000'
                    }]}>
                      {speedMetrics.securityScore}
                    </Text>
                  </View>
                )}
                {speedMetrics.performance !== undefined && (
                  <View style={styles.metricCard}>
                    <Text style={styles.metricLabel}>Performance</Text>
                    <Text style={[styles.metricValue, { 
                      color: (speedMetrics.performance as number) >= 90 ? '#00EB00' : 
                             (speedMetrics.performance as number) >= 50 ? '#FF6B00' : '#FF0000'
                    }]}>
                      {speedMetrics.performance}
                    </Text>
                  </View>
                )}
                {speedMetrics.accessibility !== undefined && (
                  <View style={styles.metricCard}>
                    <Text style={styles.metricLabel}>Accessibility</Text>
                    <Text style={[styles.metricValue, { 
                      color: (speedMetrics.accessibility as number) >= 90 ? '#00EB00' : 
                             (speedMetrics.accessibility as number) >= 50 ? '#FF6B00' : '#FF0000'
                    }]}>
                      {speedMetrics.accessibility}
                    </Text>
                  </View>
                )}
                {speedMetrics.status && (
                  <View style={styles.metricCard}>
                    <Text style={styles.metricLabel}>Status</Text>
                    <Text style={[styles.metricValue, { 
                      color: speedMetrics.status === 'Excellent' || speedMetrics.status === 'Good' ? '#00EB00' : 
                             speedMetrics.status === 'Fair' ? '#FFA500' : '#FF0000'
                    }]}>
                      {String(speedMetrics.status)}
                    </Text>
                  </View>
                )}
              </View>
            ) : null}
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={whoisLookupRef}>
        <FormCard
          title="WHOIS Lookup"
        description="Check domain owner, registration dates, and name servers"
      >
        <TextInput
          key={`whois-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. Infinet.services"
          placeholderTextColor={placeholderColor}
          autoCapitalize="words"
          value={whoisDomain}
          onChangeText={setWhoisDomain}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isLookingUpWhois && styles.buttonDisabled]} 
          onPress={handleWhoisLookup}
          disabled={isLookingUpWhois}
        >
          <Text style={styles.primaryButtonLabel}>
            {isLookingUpWhois ? "Looking Up..." : "Lookup WHOIS"}
          </Text>
        </TouchableOpacity>
        {whoisResult ? (
          <View style={styles.resultCard}>
            <Text style={styles.brandingName}>{whoisResult.domain}</Text>
            {whoisResult.whois && typeof whoisResult.whois === 'object' ? (
              <>
                {/* Domain Status */}
                {whoisResult.whois.isRegistered !== undefined ? (
                  <View style={{ marginTop: spacing.xs, marginBottom: spacing.sm }}>
                    <Text style={[styles.toolOutputSmall, { 
                      color: whoisResult.whois.isRegistered ? "#FF6B00" : "#00EB00",
                      fontWeight: "700"
                    }]}>
                      {whoisResult.whois.isRegistered ? "● Registered" : "● Available"}
                    </Text>
                  </View>
                ) : null}
                
                {/* Registrar Info - Enhanced with full contact details */}
                {whoisResult.whois.registrar ? (
                  <View style={{ marginTop: spacing.sm }}>
                    <Text style={[styles.toolOutputSmall, { fontWeight: "700", marginBottom: spacing.xs }]}>Registrar</Text>
                    <Text style={styles.toolOutput}>{String(whoisResult.whois.registrar)}</Text>
                    {whoisResult.whois.registrarName ? (
                      <Text style={styles.toolOutputSmall}>Name: {String(whoisResult.whois.registrarName)}</Text>
                    ) : null}
                    {whoisResult.whois.registrarEmail ? (
                      <Text style={[styles.toolOutputSmall, { color: '#0FA568' }]}>Email: {String(whoisResult.whois.registrarEmail)}</Text>
                    ) : null}
                    {whoisResult.whois.registrarPhone ? (
                      <Text style={styles.toolOutputSmall}>Phone: {String(whoisResult.whois.registrarPhone)}</Text>
                    ) : null}
                    {whoisResult.whois.registrarUrl ? (
                      <Text 
                        style={[styles.toolOutputSmall, { color: '#0FA568', marginTop: spacing.xs }]}
                        onPress={() => {
                          const url = String(whoisResult.whois.registrarUrl);
                          Linking.openURL(url.startsWith('http') ? url : `https://${url}`).catch(err => {
                            if (__DEV__) {
                              console.error('Failed to open URL:', err);
                            }
                          });
                        }}
                      >
                        {String(whoisResult.whois.registrarUrl)}
                      </Text>
                    ) : null}
                    {whoisResult.whois.registrarIanaId ? (
                      <Text style={[styles.toolOutputSmall, { fontStyle: "italic", color: colors.textSecondary }]}>
                        IANA ID: {String(whoisResult.whois.registrarIanaId)}
                      </Text>
                    ) : null}
                  </View>
                ) : (
                  <View style={{ marginTop: spacing.sm }}>
                    <Text style={[styles.toolOutputSmall, { fontWeight: "700", marginBottom: spacing.xs }]}>Registrar</Text>
                    <Text style={[styles.toolOutputSmall, { fontStyle: "italic", color: colors.textSecondary }]}>Not available</Text>
                  </View>
                )}
                
                {/* Dates Section - Always show creation and expiry dates prominently */}
                <View style={{ marginTop: spacing.sm }}>
                  <Text style={[styles.toolOutputSmall, { fontWeight: "700", marginBottom: spacing.xs }]}>Important Dates</Text>
                  {whoisResult.whois.creationDate ? (
                    <Text style={styles.toolOutputSmall}>Created: {String(whoisResult.whois.creationDate)}</Text>
                  ) : (
                    <Text style={[styles.toolOutputSmall, { fontStyle: "italic", color: colors.textSecondary }]}>Created: Not available</Text>
                  )}
                  {whoisResult.whois.expiryDate ? (
                    <Text style={styles.toolOutputSmall}>Expires: {String(whoisResult.whois.expiryDate)}</Text>
                  ) : (
                    <Text style={[styles.toolOutputSmall, { fontStyle: "italic", color: colors.textSecondary }]}>Expires: Not available</Text>
                  )}
                  {whoisResult.whois.updatedDate ? (
                    <Text style={styles.toolOutputSmall}>Updated: {String(whoisResult.whois.updatedDate)}</Text>
                  ) : null}
                </View>
                
                {/* Name Servers - Always show section */}
                <View style={{ marginTop: spacing.sm }}>
                  <Text style={[styles.toolOutputSmall, { fontWeight: "700", marginBottom: spacing.xs }]}>
                    Name Servers {whoisResult.whois.nameServers && Array.isArray(whoisResult.whois.nameServers) && whoisResult.whois.nameServers.length > 0 ? `(${whoisResult.whois.nameServers.length})` : ''}
                  </Text>
                  {whoisResult.whois.nameServers && Array.isArray(whoisResult.whois.nameServers) && whoisResult.whois.nameServers.length > 0 ? (
                    whoisResult.whois.nameServers.map((ns, idx) => (
                      <Text key={idx} style={[styles.toolOutputSmall, { marginLeft: spacing.xs }]}>
                        {idx + 1}. {String(ns)}
                      </Text>
                    ))
                  ) : (
                    <Text style={[styles.toolOutputSmall, { fontStyle: "italic", color: colors.textSecondary, marginLeft: spacing.xs }]}>
                      Not available
                    </Text>
                  )}
                </View>
                
                {/* Registrant Contact - Full Details (with parsing from raw data) */}
                {(() => {
                  const rawText = whoisResult.raw || '';
                  const parsedRegistrant = parseWhoisContact(rawText, 'registrant');
                  
                  const registrantInfo = {
                    name: filterRedactedValue(String(whoisResult.whois.registrantName || whoisResult.whois.registrant || parsedRegistrant?.name || '')),
                    email: filterRedactedValue(String(whoisResult.whois.registrantEmail || parsedRegistrant?.email || '')),
                    phone: filterRedactedValue(String(whoisResult.whois.registrantPhone || parsedRegistrant?.phone || '')),
                    fax: filterRedactedValue(String(whoisResult.whois.registrantFax || parsedRegistrant?.fax || '')),
                    organization: filterRedactedValue(String(whoisResult.whois.registrantOrganization || parsedRegistrant?.organization || '')),
                    address: filterRedactedValue(String(whoisResult.whois.registrantAddress || parsedRegistrant?.address || '')),
                    city: filterRedactedValue(String(whoisResult.whois.registrantCity || parsedRegistrant?.city || '')),
                    state: filterRedactedValue(String(whoisResult.whois.registrantState || parsedRegistrant?.state || '')),
                    zip: filterRedactedValue(String(whoisResult.whois.registrantZip || parsedRegistrant?.zip || '')),
                    country: filterRedactedValue(String(whoisResult.whois.registrantCountry || parsedRegistrant?.country || ''))
                  };
                  
                  // Build mailing address from components
                  const mailingAddressParts = [
                    registrantInfo.address,
                    registrantInfo.city,
                    registrantInfo.state,
                    registrantInfo.zip,
                    registrantInfo.country
                  ].filter(Boolean);
                  const mailingAddress = mailingAddressParts.length > 0 ? mailingAddressParts.join(', ') : null;
                  
                  // Check if we have any registrant info to display
                  const hasAnyRegistrantInfo = registrantInfo.name || registrantInfo.email || registrantInfo.phone || 
                                              registrantInfo.organization || registrantInfo.fax || mailingAddress;
                  
                  // Always show the section if we have any info
                  if (!hasAnyRegistrantInfo) {
                    return null;
                  }
                  
                  return (
                    <View style={{ marginTop: spacing.sm }}>
                      <Text style={[styles.toolOutputSmall, { fontWeight: "700", marginBottom: spacing.xs }]}>Registrant Contact</Text>
                      {registrantInfo.name ? (
                        <Text style={styles.toolOutputSmall}>Name: {String(registrantInfo.name)}</Text>
                      ) : null}
                      {registrantInfo.email ? (
                        <Text 
                          style={[styles.toolOutputSmall, { color: '#0FA568' }]}
                          onPress={() => Linking.openURL(`mailto:${registrantInfo.email}`).catch(err => {
                            if (__DEV__) {
                              console.error('Failed to open email:', err);
                            }
                          })}
                        >
                          Email: {String(registrantInfo.email)}
                        </Text>
                      ) : null}
                      {registrantInfo.phone ? (
                        <Text style={styles.toolOutputSmall}>Phone: {String(registrantInfo.phone)}</Text>
                      ) : null}
                      {registrantInfo.organization ? (
                        <Text style={styles.toolOutputSmall}>Organization: {String(registrantInfo.organization)}</Text>
                      ) : null}
                      {registrantInfo.address ? (
                        <Text style={styles.toolOutputSmall}>Address: {String(registrantInfo.address)}</Text>
                      ) : null}
                      {(registrantInfo.city || registrantInfo.state || registrantInfo.zip) ? (
                        <Text style={styles.toolOutputSmall}>
                          {[
                            registrantInfo.city,
                            registrantInfo.state,
                            registrantInfo.zip
                          ].filter(Boolean).join(", ")}
                        </Text>
                      ) : null}
                      {registrantInfo.country ? (
                        <Text style={styles.toolOutputSmall}>Country: {String(registrantInfo.country)}</Text>
                      ) : null}
                    </View>
                  );
                })()}

                {/* Admin Contact - Full Details (with parsing from raw data) */}
                {(() => {
                  const rawText = whoisResult.raw || '';
                  const parsedAdmin = parseWhoisContact(rawText, 'admin');
                  const adminInfo = {
                    name: filterRedactedValue(String(whoisResult.whois.adminName || parsedAdmin?.name || '')),
                    email: filterRedactedValue(String(whoisResult.whois.adminEmail || parsedAdmin?.email || '')),
                    phone: filterRedactedValue(String(whoisResult.whois.adminPhone || parsedAdmin?.phone || '')),
                    organization: filterRedactedValue(String(whoisResult.whois.adminOrganization || parsedAdmin?.organization || '')),
                    address: filterRedactedValue(String(whoisResult.whois.adminAddress || parsedAdmin?.address || '')),
                    city: filterRedactedValue(String(whoisResult.whois.adminCity || parsedAdmin?.city || '')),
                    state: filterRedactedValue(String(whoisResult.whois.adminState || parsedAdmin?.state || '')),
                    zip: filterRedactedValue(String(whoisResult.whois.adminZip || parsedAdmin?.zip || '')),
                    country: filterRedactedValue(String(whoisResult.whois.adminCountry || parsedAdmin?.country || ''))
                  };
                  
                  const hasAdminInfo = Object.values(adminInfo).some(v => v);
                  
                  return hasAdminInfo ? (
                    <View style={{ marginTop: spacing.sm }}>
                      <Text style={[styles.toolOutputSmall, { fontWeight: "700", marginBottom: spacing.xs }]}>Admin Contact</Text>
                      {adminInfo.name ? (
                        <Text style={styles.toolOutputSmall}>Name: {String(adminInfo.name)}</Text>
                      ) : null}
                      {adminInfo.email ? (
                        <Text 
                          style={[styles.toolOutputSmall, { color: '#0FA568' }]}
                          onPress={() => Linking.openURL(`mailto:${adminInfo.email}`).catch(err => {
                            if (__DEV__) {
                              console.error('Failed to open email:', err);
                            }
                          })}
                        >
                          Email: {String(adminInfo.email)}
                        </Text>
                      ) : null}
                      {adminInfo.phone ? (
                        <Text style={styles.toolOutputSmall}>Phone: {String(adminInfo.phone)}</Text>
                      ) : null}
                      {adminInfo.organization ? (
                        <Text style={styles.toolOutputSmall}>Organization: {String(adminInfo.organization)}</Text>
                      ) : null}
                      {adminInfo.address ? (
                        <Text style={styles.toolOutputSmall}>Address: {String(adminInfo.address)}</Text>
                      ) : null}
                      {(adminInfo.city || adminInfo.state || adminInfo.zip) ? (
                        <Text style={styles.toolOutputSmall}>
                          {[
                            adminInfo.city,
                            adminInfo.state,
                            adminInfo.zip
                          ].filter(Boolean).join(", ")}
                        </Text>
                      ) : null}
                      {adminInfo.country ? (
                        <Text style={styles.toolOutputSmall}>Country: {String(adminInfo.country)}</Text>
                      ) : null}
                    </View>
                  ) : null;
                })()}

                {/* Technical Contact - Full Details (with parsing from raw data) */}
                {(() => {
                  const rawText = whoisResult.raw || '';
                  const parsedTech = parseWhoisContact(rawText, 'tech');
                  const techInfo = {
                    name: filterRedactedValue(String(whoisResult.whois.techName || parsedTech?.name || '')),
                    email: filterRedactedValue(String(whoisResult.whois.techEmail || parsedTech?.email || '')),
                    phone: filterRedactedValue(String(whoisResult.whois.techPhone || parsedTech?.phone || '')),
                    organization: filterRedactedValue(String(whoisResult.whois.techOrganization || parsedTech?.organization || '')),
                    address: filterRedactedValue(String(whoisResult.whois.techAddress || parsedTech?.address || '')),
                    city: filterRedactedValue(String(whoisResult.whois.techCity || parsedTech?.city || '')),
                    state: filterRedactedValue(String(whoisResult.whois.techState || parsedTech?.state || '')),
                    zip: filterRedactedValue(String(whoisResult.whois.techZip || parsedTech?.zip || '')),
                    country: filterRedactedValue(String(whoisResult.whois.techCountry || parsedTech?.country || ''))
                  };
                  
                  const hasTechInfo = Object.values(techInfo).some(v => v);
                  
                  return hasTechInfo ? (
                    <View style={{ marginTop: spacing.sm }}>
                      <Text style={[styles.toolOutputSmall, { fontWeight: "700", marginBottom: spacing.xs }]}>Technical Contact</Text>
                      {techInfo.name ? (
                        <Text style={styles.toolOutputSmall}>Name: {String(techInfo.name)}</Text>
                      ) : null}
                      {techInfo.email ? (
                        <Text 
                          style={[styles.toolOutputSmall, { color: '#0FA568' }]}
                          onPress={() => Linking.openURL(`mailto:${techInfo.email}`).catch(err => {
                            if (__DEV__) {
                              console.error('Failed to open email:', err);
                            }
                          })}
                        >
                          Email: {String(techInfo.email)}
                        </Text>
                      ) : null}
                      {techInfo.phone ? (
                        <Text style={styles.toolOutputSmall}>Phone: {String(techInfo.phone)}</Text>
                      ) : null}
                      {techInfo.organization ? (
                        <Text style={styles.toolOutputSmall}>Organization: {String(techInfo.organization)}</Text>
                      ) : null}
                      {techInfo.address ? (
                        <Text style={styles.toolOutputSmall}>Address: {String(techInfo.address)}</Text>
                      ) : null}
                      {(techInfo.city || techInfo.state || techInfo.zip) ? (
                        <Text style={styles.toolOutputSmall}>
                          {[
                            techInfo.city,
                            techInfo.state,
                            techInfo.zip
                          ].filter(Boolean).join(", ")}
                        </Text>
                      ) : null}
                      {techInfo.country ? (
                        <Text style={styles.toolOutputSmall}>Country: {String(techInfo.country)}</Text>
                      ) : null}
                    </View>
                  ) : null;
                })()}
                
              </>
            ) : null}
            
            {/* Action Buttons */}
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md, flexWrap: "wrap" }}>
              <TouchableOpacity
                style={[styles.copyButton, { marginTop: 0 }]}
                onPress={async () => {
                  try {
                    // Create a comprehensive summary with all contact details
                    const summary = [];
                    if (whoisResult.whois && typeof whoisResult.whois === 'object') {
                      summary.push(`Domain: ${whoisResult.domain}`);
                      if (whoisResult.whois.isRegistered !== undefined) {
                        summary.push(`Status: ${whoisResult.whois.isRegistered ? 'Registered' : 'Available'}`);
                      }
                      summary.push('');
                      
                      // Registrar
                      if (whoisResult.whois.registrar) {
                        summary.push('REGISTRAR:');
                        summary.push(`  Name: ${whoisResult.whois.registrar}`);
                        if (whoisResult.whois.registrarName) summary.push(`  Contact: ${whoisResult.whois.registrarName}`);
                        if (whoisResult.whois.registrarEmail) summary.push(`  Email: ${whoisResult.whois.registrarEmail}`);
                        if (whoisResult.whois.registrarPhone) summary.push(`  Phone: ${whoisResult.whois.registrarPhone}`);
                        if (whoisResult.whois.registrarUrl) summary.push(`  URL: ${whoisResult.whois.registrarUrl}`);
                        summary.push('');
                      }
                      
                      // Dates
                      summary.push('IMPORTANT DATES:');
                      if (whoisResult.whois.creationDate) summary.push(`  Created: ${whoisResult.whois.creationDate}`);
                      if (whoisResult.whois.expiryDate) summary.push(`  Expires: ${whoisResult.whois.expiryDate}`);
                      if (whoisResult.whois.updatedDate) summary.push(`  Updated: ${whoisResult.whois.updatedDate}`);
                      summary.push('');
                      
                      // Registrant
                      if (whoisResult.whois.registrantName || whoisResult.whois.registrant || 
                          whoisResult.whois.registrantEmail || whoisResult.whois.registrantPhone) {
                        summary.push('REGISTRANT CONTACT:');
                        if (whoisResult.whois.registrantName || whoisResult.whois.registrant) {
                          summary.push(`  Name: ${whoisResult.whois.registrantName || whoisResult.whois.registrant}`);
                        }
                        if (whoisResult.whois.registrantEmail) summary.push(`  Email: ${whoisResult.whois.registrantEmail}`);
                        if (whoisResult.whois.registrantPhone) summary.push(`  Phone: ${whoisResult.whois.registrantPhone}`);
                        if (whoisResult.whois.registrantOrganization) summary.push(`  Organization: ${whoisResult.whois.registrantOrganization}`);
                        if (whoisResult.whois.registrantAddress) summary.push(`  Address: ${whoisResult.whois.registrantAddress}`);
                        const registrantLocation = [
                          whoisResult.whois.registrantCity,
                          whoisResult.whois.registrantState,
                          whoisResult.whois.registrantZip
                        ].filter(Boolean).join(", ");
                        if (registrantLocation) summary.push(`  Location: ${registrantLocation}`);
                        if (whoisResult.whois.registrantCountry) summary.push(`  Country: ${whoisResult.whois.registrantCountry}`);
                        summary.push('');
                      }
                      
                      // Admin Contact
                      if (whoisResult.whois.adminName || whoisResult.whois.adminEmail || whoisResult.whois.adminPhone) {
                        summary.push('ADMIN CONTACT:');
                        if (whoisResult.whois.adminName) summary.push(`  Name: ${whoisResult.whois.adminName}`);
                        if (whoisResult.whois.adminEmail) summary.push(`  Email: ${whoisResult.whois.adminEmail}`);
                        if (whoisResult.whois.adminPhone) summary.push(`  Phone: ${whoisResult.whois.adminPhone}`);
                        if (whoisResult.whois.adminOrganization) summary.push(`  Organization: ${whoisResult.whois.adminOrganization}`);
                        if (whoisResult.whois.adminAddress) summary.push(`  Address: ${whoisResult.whois.adminAddress}`);
                        const adminLocation = [
                          whoisResult.whois.adminCity,
                          whoisResult.whois.adminState,
                          whoisResult.whois.adminZip
                        ].filter(Boolean).join(", ");
                        if (adminLocation) summary.push(`  Location: ${adminLocation}`);
                        if (whoisResult.whois.adminCountry) summary.push(`  Country: ${whoisResult.whois.adminCountry}`);
                        summary.push('');
                      }
                      
                      // Technical Contact
                      if (whoisResult.whois.techName || whoisResult.whois.techEmail || whoisResult.whois.techPhone) {
                        summary.push('TECHNICAL CONTACT:');
                        if (whoisResult.whois.techName) summary.push(`  Name: ${whoisResult.whois.techName}`);
                        if (whoisResult.whois.techEmail) summary.push(`  Email: ${whoisResult.whois.techEmail}`);
                        if (whoisResult.whois.techPhone) summary.push(`  Phone: ${whoisResult.whois.techPhone}`);
                        if (whoisResult.whois.techOrganization) summary.push(`  Organization: ${whoisResult.whois.techOrganization}`);
                        if (whoisResult.whois.techAddress) summary.push(`  Address: ${whoisResult.whois.techAddress}`);
                        const techLocation = [
                          whoisResult.whois.techCity,
                          whoisResult.whois.techState,
                          whoisResult.whois.techZip
                        ].filter(Boolean).join(", ");
                        if (techLocation) summary.push(`  Location: ${techLocation}`);
                        if (whoisResult.whois.techCountry) summary.push(`  Country: ${whoisResult.whois.techCountry}`);
                        summary.push('');
                      }
                      
                      // Name Servers
                      if (whoisResult.whois.nameServers && Array.isArray(whoisResult.whois.nameServers) && whoisResult.whois.nameServers.length > 0) {
                        summary.push(`NAME SERVERS (${whoisResult.whois.nameServers.length}):`);
                        whoisResult.whois.nameServers.forEach((ns, idx) => {
                          summary.push(`  ${idx + 1}. ${ns}`);
                        });
                      }
                    }
                    await Clipboard.setStringAsync(summary.join('\n'));
                    Alert.alert("Copied", "WHOIS summary with full contact details copied to clipboard.");
                  } catch (error) {
                    Alert.alert("Copy Failed", "Unable to copy WHOIS data. Try again.");
                  }
                }}
              >
                <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
                <Text style={styles.copyButtonLabel}>Copy Summary</Text>
              </TouchableOpacity>
              {whoisResult.raw ? (
                <TouchableOpacity
                  style={[styles.copyButton, { marginTop: 0 }]}
                  onPress={async () => {
                    try {
                      await Clipboard.setStringAsync(whoisResult.raw);
                      Alert.alert("Copied", "Raw WHOIS data copied to clipboard.");
                    } catch (error) {
                      Alert.alert("Copy Failed", "Unable to copy raw data. Try again.");
                    }
                  }}
                >
                  <Ionicons name="document-text-outline" size={16} color={colors.textPrimary} />
                  <Text style={styles.copyButtonLabel}>Copy Raw Data</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={ipLookupRef}>
        <FormCard
          title="IP Address Lookup"
        description="Get IP info, location, ISP"
      >
        <TextInput
          key={`ip-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. 120.80.70.8"
          placeholderTextColor={placeholderColor}
          value={ipAddress}
          onChangeText={setIpAddress}
          keyboardType="numeric"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isLookingUpIp && styles.buttonDisabled]} 
          onPress={handleIpLookup}
          disabled={isLookingUpIp}
        >
          <Text style={styles.primaryButtonLabel}>
            {isLookingUpIp ? "Looking Up..." : "Lookup IP"}
          </Text>
        </TouchableOpacity>
        {ipResult ? (
          <View style={styles.resultCard}>
            <Text style={styles.brandingName}>IP: {ipResult.ip}</Text>
            <Text style={styles.toolOutputSmall}>Location: {ipResult.location}</Text>
            <Text style={styles.toolOutputSmall}>Country: {ipResult.country}</Text>
            <Text style={styles.toolOutputSmall}>ISP: {ipResult.isp}</Text>
            {ipResult.city ? (
              <Text style={styles.toolOutputSmall}>City: {ipResult.city}</Text>
            ) : null}
            <TouchableOpacity
              style={styles.copyButton}
              onPress={async () => {
                try {
                  const summary = `IP: ${ipResult.ip}\nLocation: ${ipResult.location}\nCountry: ${ipResult.country}\nISP: ${ipResult.isp}${ipResult.city ? `\nCity: ${ipResult.city}` : ""}`;
                  await Clipboard.setStringAsync(summary);
                  Alert.alert("Copied", "IP lookup results copied to clipboard.");
                } catch (error) {
                  Alert.alert("Copy Failed", "Unable to copy results. Try again.");
                }
              }}
            >
              <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
              <Text style={styles.copyButtonLabel}>Copy Results</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={qrCodeGeneratorRef}>
      <FormCard
          title="QR Code Generator"
          description="Create instant QR codes for websites or social profiles"
      >
        <TextInput
          key={`qr-url-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. https://infinet.services"
          placeholderTextColor={placeholderColor}
          autoCapitalize="none"
          value={qrUrl}
          onChangeText={setQrUrl}
        />
        <TextInput
          key={`qr-label-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. InfiNet (optional)"
          placeholderTextColor={placeholderColor}
          value={qrLabel}
          onChangeText={setQrLabel}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isGeneratingQr && styles.buttonDisabled]} 
          onPress={handleQrGenerate}
          disabled={isGeneratingQr}
        >
          <Text style={styles.primaryButtonLabel}>
            {isGeneratingQr ? "Generating..." : "Generate QR Code"}
          </Text>
        </TouchableOpacity>
        {qrData ? (
          <View style={styles.resultCard}>
            <View style={styles.qrPreview}>
              <ViewShot
                ref={qrViewShotRef}
                options={{ format: "png", quality: 1.0 }}
                style={styles.qrCanvas}
              >
                <QRCode
                  value={String(qrData.svgValue)}
                  size={128}
                  backgroundColor={colors.surface}
                  color={colors.textPrimary}
                  getRef={(ref) => {
                    qrSvgRef.current = ref;
                  }}
                />
                {qrData.label ? <Text style={styles.qrLabel}>{String(qrData.label)}</Text> : null}
              </ViewShot>
              <TouchableOpacity style={[styles.qrDownloadButton, { backgroundColor: colors.electricGreen, borderWidth: 0 }]} onPress={handleQrDownload}>
                <Ionicons name="download-outline" size={16} color={isDark ? "#000000" : colors.textPrimary} />
                <Text style={[styles.qrDownloadLabel, { color: isDark ? "#000000" : colors.textPrimary }]}>Download</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        </FormCard>
      </View>

      <View ref={fileConverterRef}>
        <FormCard title="File Converter" description="Transform your files into friendly formats in seconds">
        <TouchableOpacity style={styles.filePickButton} onPress={handleFilePick}>
          <Ionicons name="document-outline" size={16} color={colors.textPrimary} />
          <Text style={styles.filePickLabel}>{fileToConvert ? "Change File" : "Select File"}</Text>
        </TouchableOpacity>
        {fileToConvert ? (
          <View style={styles.fileMeta}>
            <Text style={styles.fileMetaName}>{fileToConvert.name}</Text>
            {fileToConvert.size ? (
              <Text style={styles.fileMetaDetail}>{formatFileSize(fileToConvert.size)}</Text>
            ) : null}
            {fileToConvert.mimeType ? (
              <Text style={styles.fileMetaDetail}>{fileToConvert.mimeType}</Text>
            ) : null}
          </View>
        ) : null}
        {!fileToConvert ? (
          <Text style={styles.fileHint}>
            {isWeb ? "Select a document to convert" : "Select a document to convert"}
          </Text>
        ) : null}
        <Text style={styles.fileFieldLabel}>Desired filename (optional)</Text>
        <TextInput
          key={`filename-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. Brand-guidelines"
          placeholderTextColor={placeholderColor}
          value={fileNameInput}
          onChangeText={setFileNameInput}
        />
        {renderPills(
          "Convert To",
          supportedFormats.map(f => f.toString()),
          targetFormat,
          (option) => setTargetFormat(option as FileFormatOption),
          "Choose an output format"
        )}
        {isConverting ? (
          <View style={styles.progressContainer}>
            <View style={styles.progressBarContainer}>
              <Animated.View 
                style={[
                  styles.progressBar, 
                  { 
                    width: progressAnim.interpolate({
                      inputRange: [0, 100],
                      outputRange: ['0%', '100%'],
                    }),
                    minWidth: conversionProgress > 0 ? 4 : 0
                  }
                ]} 
              />
            </View>
            <Text style={styles.progressText}>{Math.round(conversionProgress)}%</Text>
          </View>
        ) : null}
        <TouchableOpacity
          style={[
            styles.primaryButton,
            isConverting && styles.fileConvertButtonDisabled
          ]}
          onPress={handleFileConvert}
          disabled={isConverting}
        >
          <Text style={styles.primaryButtonLabel}>
            {isConverting ? "Converting..." : "Convert File"}
          </Text>
        </TouchableOpacity>
        {conversionResult ? (
          <View style={styles.resultCard}>
            <Text style={styles.brandingName}>Converted File</Text>
            <Text style={styles.toolOutputSmall}>{conversionResult.fileName}</Text>
            {conversionResult.size ? (
              <Text style={styles.toolOutputSmall}>
                Size: {formatFileSize(conversionResult.size)}
              </Text>
            ) : null}
            <TouchableOpacity
              style={[styles.copyButton, { marginTop: spacing.sm, backgroundColor: colors.electricGreen, borderWidth: 0 }]}
              onPress={async () => {
                try {
                  if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(conversionResult.uri, {
                      dialogTitle: `Share ${conversionResult.fileName}`,
                      mimeType: getMimeTypeForFormat(targetFormat)
                    });
                  } else {
                    // Fallback: save to media library
                    const permission = await MediaLibrary.requestPermissionsAsync();
                    if (permission.status === "granted" || (permission.status as string) === "limited") {
                      const asset = await MediaLibrary.createAssetAsync(conversionResult.uri);
                      if (asset) {
                        Alert.alert("Saved", `Converted file saved to your library as ${conversionResult.fileName}.`);
                      }
                    } else {
                      Alert.alert("Permission needed", "Please grant access to save the file.");
                    }
                  }
                } catch (error) {
                  Alert.alert("Download Failed", "Unable to download file. Please try again.");
                }
              }}
            >
                <Ionicons name="download-outline" size={16} color={isDark ? "#000000" : colors.textPrimary} />
                <Text style={[styles.copyButtonLabel, { color: isDark ? "#000000" : colors.textPrimary }]}>Download File</Text>
            </TouchableOpacity>
          </View>
        ) : conversionMessage ? (
          <Text style={styles.toolOutput}>{conversionMessage}</Text>
        ) : null}
        </FormCard>
      </View>

      <View ref={imageResizerRef}>
        <FormCard
          title="Image Optimizer"
          description="Resize, compress, and maintain images' aspect ratio"
        >
        <TouchableOpacity style={styles.filePickButton} onPress={handleImagePickForResize}>
          <Ionicons name="image-outline" size={16} color={colors.textPrimary} />
          <Text style={styles.filePickLabel}>{imageToResize ? "Change Image" : "Select Image"}</Text>
        </TouchableOpacity>
        {imageToResize ? (
          <View style={styles.fileMeta}>
            <Text style={styles.fileMetaName}>{imageToResize.name}</Text>
            {imageToResize.size ? (
              <Text style={styles.fileMetaDetail}>{formatFileSize(imageToResize.size)}</Text>
            ) : null}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
          <TextInput
            key={`resize-width-${user?.email || 'anonymous'}`}
            style={[styles.input, { flex: 1 }]}
            placeholder="Width (px)"
            placeholderTextColor={placeholderColor}
            value={resizeWidth}
            onChangeText={setResizeWidth}
            keyboardType="numeric"
          />
          <TextInput
            key={`resize-height-${user?.email || 'anonymous'}`}
            style={[styles.input, { flex: 1 }]}
            placeholder="Height (px)"
            placeholderTextColor={placeholderColor}
            value={resizeHeight}
            onChangeText={setResizeHeight}
            keyboardType="numeric"
          />
        </View>
        <TextInput
          key={`compression-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Compression quality (1-100)"
          placeholderTextColor={placeholderColor}
          value={compressionQuality}
          onChangeText={setCompressionQuality}
          keyboardType="numeric"
        />
        <TouchableOpacity
          style={[styles.copyButton, { marginTop: 0, marginBottom: spacing.sm }]}
          onPress={() => setMaintainAspectRatio(!maintainAspectRatio)}
        >
          <Ionicons name={maintainAspectRatio ? "checkbox-outline" : "square-outline"} size={16} color={colors.textPrimary} />
          <Text style={styles.copyButtonLabel}>Maintain Aspect Ratio</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.primaryButton, isResizing && styles.buttonDisabled]} 
          onPress={handleImageResize}
          disabled={isResizing}
        >
          <Text style={styles.primaryButtonLabel}>
            {isResizing ? "Resizing..." : "Resize & Compress"}
          </Text>
        </TouchableOpacity>
        {resizeResult ? (
          <View style={styles.resultCard}>
            <Text style={styles.brandingName}>Resized Image</Text>
            <Text style={styles.toolOutputSmall}>
              Original: {formatFileSize(resizeResult.originalSize)} → New: {formatFileSize(resizeResult.size)}
            </Text>
            <Text style={styles.toolOutputSmall}>
              Saved: {formatFileSize(resizeResult.originalSize - resizeResult.size)}
            </Text>
            <TouchableOpacity
              style={[styles.copyButton, { marginTop: spacing.sm, paddingHorizontal: spacing.sm, backgroundColor: colors.electricGreen, borderWidth: 0 }]}
              onPress={async () => {
                try {
                  if (await Sharing.isAvailableAsync()) {
                    const baseName = imageToResize?.name ? imageToResize.name.replace(/\.[^/.]+$/, "") : "resized-image";
                    const fileName = `${baseName}-${resizeWidth || "auto"}x${resizeHeight || "auto"}.jpg`;
                    await Sharing.shareAsync(resizeResult.uri, {
                      dialogTitle: `Share ${fileName}`,
                      mimeType: "image/jpeg",
                      UTI: Platform.OS === 'ios' ? "public.jpeg" : undefined
                    });
                  } else {
                    // Fallback: save to media library
                    const permission = await MediaLibrary.requestPermissionsAsync();
                    if (permission.status === "granted" || (permission.status as string) === "limited") {
                      const asset = await MediaLibrary.createAssetAsync(resizeResult.uri);
                      if (asset) {
                        const baseName = imageToResize?.name ? imageToResize.name.replace(/\.[^/.]+$/, "") : "resized-image";
                        const fileName = `${baseName}-${resizeWidth || "auto"}x${resizeHeight || "auto"}.jpg`;
                        Alert.alert("Saved", `Resized image saved to your library as ${fileName}.`);
                      }
                    } else {
                      Alert.alert("Permission needed", "Please grant access to save the image.");
                    }
                  }
                } catch (error) {
                  Alert.alert("Download Failed", "Unable to download image. Please try again.");
                }
              }}
            >
                <Ionicons name="download-outline" size={16} color={isDark ? "#000000" : colors.textPrimary} />
                <Text style={[styles.copyButtonLabel, { color: isDark ? "#000000" : colors.textPrimary }]}>Download</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={faviconGeneratorRef}>
        <FormCard
          title="Favicon Generator"
        description="Generate favicon.ico (48x48) and PNG sizes (32x32, 96x96, 180x180, 152x152, 192x192, 512x512) from your image"
      >
        <TouchableOpacity style={styles.filePickButton} onPress={handleImagePickForFavicon}>
          <Ionicons name="image-outline" size={16} color={colors.textPrimary} />
          <Text style={styles.filePickLabel}>{imageForFavicon ? "Change Image" : "Select Image"}</Text>
        </TouchableOpacity>
        {imageForFavicon ? (
          <View style={styles.fileMeta}>
            <Text style={styles.fileMetaName}>{imageForFavicon.name}</Text>
            {imageForFavicon.size ? (
              <Text style={styles.fileMetaDetail}>{formatFileSize(imageForFavicon.size)}</Text>
            ) : null}
          </View>
        ) : null}
        <TouchableOpacity 
          style={[styles.primaryButton, { marginTop: spacing.md }, isGeneratingFavicon && styles.buttonDisabled]} 
          onPress={handleFaviconGenerate}
          disabled={isGeneratingFavicon}
        >
          <Text style={styles.primaryButtonLabel}>
            {isGeneratingFavicon ? "Generating..." : "Generate Favicons"}
          </Text>
        </TouchableOpacity>
        {faviconResult && faviconResult.length > 0 ? (
          <View style={styles.resultCard}>
            <Text style={styles.brandingName}>Generated Favicons</Text>
            {faviconResult.map((favicon, index) => (
              <View key={index} style={{ marginTop: spacing.sm, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: colors.textPrimary }}>
                  {favicon.size} ({favicon.format.toUpperCase()})
                </Text>
                <TouchableOpacity
                  style={[
                    styles.copyButton,
                    {
                      marginTop: 0,
                      paddingHorizontal: spacing.sm,
                      backgroundColor: colors.electricGreen,
                      borderWidth: 0,
                      shadowColor: "#000",
                      shadowOffset: { width: 0, height: 4 },
                      shadowOpacity: 0.3,
                      shadowRadius: 6,
                      elevation: 5
                    }
                  ]}
                  onPress={async () => {
                    try {
                      if (await Sharing.isAvailableAsync()) {
                        const fileName = (favicon as { fileName?: string }).fileName || `favicon-${favicon.size}.${favicon.format}`;
                        await Sharing.shareAsync(favicon.uri, {
                          dialogTitle: `Share ${fileName}`,
                          mimeType: favicon.format === "ico" ? "image/x-icon" : "image/png",
                          UTI: Platform.OS === 'ios' ? (favicon.format === "ico" ? "com.microsoft.ico" : "public.png") : undefined
                        });
                      } else {
                        // Fallback: save to media library
                        const permission = await MediaLibrary.requestPermissionsAsync();
                        if (permission.status === "granted" || (permission.status as string) === "limited") {
                          const asset = await MediaLibrary.createAssetAsync(favicon.uri);
                          if (asset) {
                            Alert.alert("Saved", `Favicon saved to your library as ${(favicon as { fileName?: string }).fileName || `favicon-${favicon.size}.${favicon.format}`}.`);
                          }
                        } else {
                          Alert.alert("Permission needed", "Please grant access to save the favicon.");
                        }
                      }
                    } catch (error) {
                      Alert.alert("Share Failed", "Unable to share favicon. Try again.");
                    }
                  }}
                >
                  <Ionicons name="download-outline" size={14} color={isDark ? "#000000" : colors.textPrimary} />
                  <Text style={[styles.copyButtonLabel, { fontSize: 12, color: isDark ? "#000000" : colors.textPrimary }]}>Download</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={colorPaletteRef}>
        <FormCard
          title="Palette Color Mixer"
        description="Mix multiple colors, get gradients, and export ready-to-use palettes"
      >
        <TextInput
          key={`color-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. Blue white or #00F0FF #FFFFFF"
          placeholderTextColor={placeholderColor}
          value={colorBase}
          onChangeText={setColorBase}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isGeneratingPalette && styles.buttonDisabled]} 
          onPress={handleColorPalette}
          disabled={isGeneratingPalette}
        >
          <Text style={styles.primaryButtonLabel}>
            {isGeneratingPalette ? "Generating..." : "Generate Palette"}
          </Text>
        </TouchableOpacity>
        {colorPalette ? (
          <View style={styles.resultCard}>
            {colorPalette.map((color, index) => (
              <View key={index} style={styles.brandingPaletteItem}>
                <View style={[styles.brandingSwatch, { backgroundColor: color.hex, width: 60, height: 40 }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.brandingSwatchLabel}>{color.type}</Text>
                  <Text style={[styles.brandingSwatchLabel, { fontWeight: "700", color: colors.textPrimary }]}>{color.hex}</Text>
                  {color.percentages ? (
                    <Text style={[styles.brandingSwatchLabel, { fontSize: 11, color: colors.textPrimary, marginTop: 2 }]}>
                      {color.percentages}
            </Text>
                  ) : null}
                  </View>
              </View>
            ))}
            <TouchableOpacity
              style={styles.copyButton}
              onPress={async () => {
                try {
                  const css = colorPalette.map((c) => {
                    const comment = c.percentages ? ` /* ${c.percentages} */` : "";
                    return `  --${c.type.toLowerCase().replace(/\s+/g, "-")}: ${c.hex};${comment}`;
                  }).join("\n");
                  const json = JSON.stringify(
                    colorPalette.map((c, i) => ({
                      hex: c.hex,
                      type: c.type,
                      percentages: c.percentages || undefined
                    })),
                    null,
                    2
                  );
                  const copyText = `CSS:\n:root {\n${css}\n}\n\nJSON:\n${json}`;
                  await Clipboard.setStringAsync(copyText);
                  Alert.alert("Copied", "Palette copied as CSS and JSON.");
                } catch (error) {
                  Alert.alert("Copy Failed", "Unable to copy palette. Try again.");
                }
              }}
            >
              <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
              <Text style={styles.copyButtonLabel}>Copy as CSS/JSON</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={businessNameGeneratorRef}>
        <FormCard
          title="Business Name Generator"
        description="Generate business name ideas from keywords with availability suggestions"
      >
        <TextInput
          key={`business-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. Tech, automation, AI"
          placeholderTextColor={placeholderColor}
          value={businessNameKeywords}
          onChangeText={setBusinessNameKeywords}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isGeneratingNames && styles.buttonDisabled]} 
          onPress={handleBusinessNames}
          disabled={isGeneratingNames}
        >
          <Text style={styles.primaryButtonLabel}>
            {isGeneratingNames ? "Generating..." : "Generate Names"}
          </Text>
        </TouchableOpacity>
        {businessNames.map((item, index) => (
          <View key={index} style={styles.resultCard}>
            <Text style={styles.brandingName}>{item.name}</Text>
            <Text style={styles.toolOutputSmall}>
              Domain: {item.domain} · {item.availability}
            </Text>
          <TouchableOpacity
              style={styles.copyButton}
              onPress={async () => {
                try {
                  await Clipboard.setStringAsync(item.name);
                  Alert.alert("Copied", "Name copied to clipboard.");
                } catch (error) {
                  Alert.alert("Copy Failed", "Unable to copy name. Try again.");
                }
              }}
            >
              <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
              <Text style={styles.copyButtonLabel}>Copy Name</Text>
            </TouchableOpacity>
          </View>
        ))}
      </FormCard>
      </View>

      <View ref={seoPreviewRef}>
        <FormCard
          title="SEO Preview"
        description="Test different title and description combinations to see which scores best for SEO"
      >
        <TextInput
          key={`seo-title-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. InfiNet – Internet Business Solutions"
          placeholderTextColor={placeholderColor}
          autoCapitalize="sentences"
          value={seoTitle}
          onChangeText={setSeoTitle}
        />
        <TextInput
          key={`seo-desc-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. Automate workflows, generate content, etc."
          placeholderTextColor={placeholderColor}
          autoCapitalize="sentences"
          value={seoDescription}
          onChangeText={setSeoDescription}
        />
        <TextInput
          key={`seo-url-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="e.g. https://infinet.services/hub"
          placeholderTextColor={placeholderColor}
          autoCapitalize="none"
          value={seoUrl}
          onChangeText={setSeoUrl}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isPreviewing && styles.buttonDisabled]} 
          onPress={handleSeoPreview}
          disabled={isPreviewing}
        >
          <Text style={styles.primaryButtonLabel}>
            {isPreviewing ? "Previewing..." : "Preview"}
          </Text>
        </TouchableOpacity>
        {seoPreview ? (
          <View style={styles.resultCard}>
            <Text style={styles.seoTitle}>{String(seoPreview.title)}</Text>
            <Text style={styles.seoUrl}>{String(seoPreview.url)}</Text>
            <Text style={styles.seoDescription}>{String(seoPreview.description)}</Text>
            <Text style={styles.seoScore}>
              {`Score: ${seoScoreDetails.badge} ${seoScoreDetails.label}${typeof seoScoreDetails.score === "number" ? ` (${seoScoreDetails.score}/100)` : ""}`}
            </Text>
          </View>
        ) : null}
      </FormCard>
      </View>

      <View ref={utmGeneratorRef}>
        <FormCard
          title="UTM Parameter Generator"
        description="Generate UTM tracking URLs for marketing analytics"
      >
        <TextInput
          key={`utm-url-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Base URL (e.g. https://infinet.services)"
          placeholderTextColor={placeholderColor}
          autoCapitalize="none"
          value={utmUrl}
          onChangeText={setUtmUrl}
        />
        <TextInput
          key={`utm-source-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Source (e.g. google, newsletter)"
          placeholderTextColor={placeholderColor}
          value={utmSource}
          onChangeText={setUtmSource}
        />
        <TextInput
          key={`utm-medium-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Medium (e.g. cpc, email)"
          placeholderTextColor={placeholderColor}
          value={utmMedium}
          onChangeText={setUtmMedium}
        />
        <TextInput
          key={`utm-campaign-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Campaign (e.g. summer-sale)"
          placeholderTextColor={placeholderColor}
          value={utmCampaign}
          onChangeText={setUtmCampaign}
        />
        <TextInput
          key={`utm-term-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Term (optional)"
          placeholderTextColor={placeholderColor}
          value={utmTerm}
          onChangeText={setUtmTerm}
        />
        <TextInput
          key={`utm-content-${user?.email || 'anonymous'}`}
          style={styles.input}
          placeholder="Content (optional)"
          placeholderTextColor={placeholderColor}
          value={utmContent}
          onChangeText={setUtmContent}
        />
        <TouchableOpacity 
          style={[styles.primaryButton, isGeneratingUtm && styles.buttonDisabled]} 
          onPress={handleUtmGenerate}
          disabled={isGeneratingUtm}
        >
          <Text style={styles.primaryButtonLabel}>
            {isGeneratingUtm ? "Generating..." : "Generate UTM URL"}
          </Text>
        </TouchableOpacity>
        {utmResult ? (
          <View style={styles.resultCard}>
            <Text style={styles.brandingName}>UTM URL:</Text>
            <Text style={styles.toolOutput}>{utmResult}</Text>
            <TouchableOpacity
              style={styles.copyButton}
              onPress={async () => {
                try {
                  await Clipboard.setStringAsync(utmResult);
                  Alert.alert("Copied", "UTM URL copied to clipboard.");
                } catch (error) {
                  Alert.alert("Copy Failed", "Unable to copy URL. Try again.");
                }
              }}
            >
              <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
              <Text style={styles.copyButtonLabel}>Copy URL</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </FormCard>
      </View>

      <View style={styles.historyCard}>
      <SectionHeader
        title="History"
        subtitle={token ? "Recent tool actions" : "Guest history (login for full timeline)"}
      />
        <ScrollView style={styles.historyScroll} nestedScrollEnabled>
        {personalHistory.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
        ))}
        {personalHistory.length === 0 ? (
          <Text style={styles.emptyText}>No history yet. Run a tool to see results here.</Text>
        ) : null}
        </ScrollView>
      </View>
    </ScrollView>
  );
};

const HistoryRow = ({ entry }: { entry: ToolHistoryItem }) => {
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const inputEntries = Object.entries(entry.input ?? {}).filter(
    ([, value]) => Boolean(value?.toString().trim())
  );

  const historyStyles = useMemo(() => StyleSheet.create({
    historyRow: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.sm,
      padding: spacing.sm,
      marginBottom: spacing.sm,
      backgroundColor: isDark ? `${colors.electricBlue}10` : "#F8FBFF"
    },
    historyHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.xs,
      gap: spacing.sm
    },
    historyTool: {
      fontWeight: "700",
      color: colors.textPrimary,
      flexShrink: 1
    },
    historyDate: {
      color: colors.textSecondary,
      fontSize: 12,
      flexShrink: 0
    },
    historyLabel: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: spacing.xs
    },
    historySummary: {
      color: colors.textPrimary,
      marginTop: spacing.xs
    },
    historyValue: {
      color: colors.textSecondary,
      marginTop: spacing.xs
    }
  }), [colors, isDark]);

  return (
  <View style={historyStyles.historyRow}>
    <View style={historyStyles.historyHeader}>
      <Text style={historyStyles.historyTool}>{entry.tool}</Text>
      <Text style={historyStyles.historyDate}>{new Date(entry.timestamp).toLocaleString()}</Text>
    </View>
      {entry.summary ? <Text style={historyStyles.historySummary}>{entry.summary}</Text> : null}
      {inputEntries.length ? (
        <>
          <Text style={historyStyles.historyLabel}>Details</Text>
          {inputEntries.map(([key, value]) => (
            <Text key={key} style={historyStyles.historyValue}>
              {`${key}: ${value}`}
            </Text>
          ))}
        </>
      ) : null}
  </View>
);
};

export default ToolsScreen;

