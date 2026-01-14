import React from 'react';
import { Text, StyleSheet, TextStyle, Platform } from 'react-native';

interface MarkdownTextProps {
  children: string;
  style?: TextStyle | TextStyle[];
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({ children, style }) => {
  if (!children) return null;

  // Parse markdown and render with proper styling
  const renderMarkdown = (text: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    let key = 0;
    let remainingText = text;

    // Process bold first (before italic to avoid conflicts)
    const boldRegex = /\*\*(.*?)\*\*/g;
    const italicRegex = /(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)/g;
    
    // Split by lines to handle lists
    const lines = remainingText.split('\n');
    
    lines.forEach((line, lineIndex) => {
      // Handle numbered lists: 1. 2. 3.
      if (/^\d+\.\s/.test(line)) {
        const match = line.match(/^(\d+\.\s)(.*)/);
        if (match) {
          const numberPart = match[1];
          const content = match[2];
          
          parts.push(
            <Text key={key++} style={style}>
              {numberPart}
            </Text>
          );
          
          // Process markdown in content
          const contentParts = parseInlineMarkdown(content, style, key);
          parts.push(...contentParts.content);
          key = contentParts.nextKey;
          
          if (lineIndex < lines.length - 1) {
            parts.push(<Text key={key++}>{'\n'}</Text>);
          }
          return;
        }
      }
      
      // Handle bullet lists: - * +
      if (/^[-*+]\s/.test(line)) {
        const content = line.replace(/^[-*+]\s/, '');
        
        parts.push(
          <Text key={key++} style={style}>
            {'\u2022 '}
          </Text>
        );
        
        // Process markdown in content
        const contentParts = parseInlineMarkdown(content, style, key);
        parts.push(...contentParts.content);
        key = contentParts.nextKey;
        
        if (lineIndex < lines.length - 1) {
          parts.push(<Text key={key++}>{'\n'}</Text>);
        }
        return;
      }
      
      // Regular line - process markdown
      const contentParts = parseInlineMarkdown(line, style, key);
      parts.push(...contentParts.content);
      key = contentParts.nextKey;
      
      if (lineIndex < lines.length - 1) {
        parts.push(<Text key={key++}>{'\n'}</Text>);
      }
    });

    return parts.length > 0 ? parts : [<Text key={0} style={style}>{text}</Text>];
  };

  // Parse inline markdown (bold, italic, code)
  const parseInlineMarkdown = (text: string, baseStyle: TextStyle | TextStyle[] | undefined, startKey: number): { content: React.ReactNode[]; nextKey: number } => {
    const parts: React.ReactNode[] = [];
    let key = startKey;
    let remaining = text;
    let lastIndex = 0;

    // Find all markdown patterns
    const patterns: Array<{ start: number; end: number; text: string; style: TextStyle }> = [];
    
    // Bold: **text** or __text__
    const boldMatches = [...remaining.matchAll(/\*\*(.*?)\*\*/g)];
    boldMatches.forEach(match => {
      if (match.index !== undefined) {
        patterns.push({
          start: match.index,
          end: match.index + match[0].length,
          text: match[1],
          style: styles.bold,
        });
      }
    });
    
    const boldUnderscoreMatches = [...remaining.matchAll(/__(.*?)__/g)];
    boldUnderscoreMatches.forEach(match => {
      if (match.index !== undefined) {
        // Check if it overlaps with bold asterisks
        const overlaps = patterns.some(p => 
          !(match.index! >= p.end || match.index! + match[0].length <= p.start)
        );
        if (!overlaps) {
          patterns.push({
            start: match.index,
            end: match.index + match[0].length,
            text: match[1],
            style: styles.bold,
          });
        }
      }
    });
    
    // Italic: *text* or _text_ (but not **text**)
    const italicMatches = [...remaining.matchAll(/(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)/g)];
    italicMatches.forEach(match => {
      if (match.index !== undefined) {
        // Check if it's inside bold markers
        const insideBold = patterns.some(p => 
          match.index! >= p.start && match.index! + match[0].length <= p.end
        );
        if (!insideBold) {
          patterns.push({
            start: match.index,
            end: match.index + match[0].length,
            text: match[1],
            style: styles.italic,
          });
        }
      }
    });
    
    // Code: `code`
    const codeMatches = [...remaining.matchAll(/`([^`]+)`/g)];
    codeMatches.forEach(match => {
      if (match.index !== undefined) {
        patterns.push({
          start: match.index,
          end: match.index + match[0].length,
          text: match[1],
          style: styles.code,
        });
      }
    });

    // Sort by start position
    patterns.sort((a, b) => a.start - b.start);

    // Remove overlaps (keep first)
    const nonOverlapping: typeof patterns = [];
    for (const pattern of patterns) {
      const overlaps = nonOverlapping.some(p => 
        !(pattern.end <= p.start || pattern.start >= p.end)
      );
      if (!overlaps) {
        nonOverlapping.push(pattern);
      }
    }

    // Build parts
    for (const pattern of nonOverlapping) {
      // Add text before pattern
      if (pattern.start > lastIndex) {
        const beforeText = remaining.substring(lastIndex, pattern.start);
        if (beforeText) {
          parts.push(
            <Text key={key++} style={baseStyle}>
              {beforeText}
            </Text>
          );
        }
      }

      // Add pattern text with style
      parts.push(
        <Text key={key++} style={[baseStyle, pattern.style]}>
          {pattern.text}
        </Text>
      );

      lastIndex = pattern.end;
    }

    // Add remaining text
    if (lastIndex < remaining.length) {
      const afterText = remaining.substring(lastIndex);
      if (afterText) {
        parts.push(
          <Text key={key++} style={baseStyle}>
            {afterText}
          </Text>
        );
      }
    }

    // If no patterns found, return plain text
    if (parts.length === 0) {
      return {
        content: [<Text key={key++} style={baseStyle}>{text}</Text>],
        nextKey: key + 1,
      };
    }

    return { content: parts, nextKey: key };
  };

  return <Text style={style} selectable>{renderMarkdown(children)}</Text>;
};

const styles = StyleSheet.create({
  bold: {
    fontWeight: 'bold',
  },
  italic: {
    fontStyle: 'italic',
  },
  code: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 3,
  },
});
