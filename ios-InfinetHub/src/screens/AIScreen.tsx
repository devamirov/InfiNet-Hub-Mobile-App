import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  Image,
  Linking,
  ActivityIndicator,
  Animated,
  Dimensions,
  Keyboard,
  I18nManager,
  TouchableWithoutFeedback,
  Modal
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Audio } from "expo-av"; // Keep for playback
import { 
  useAudioRecorder, 
  setAudioModeAsync, 
  requestRecordingPermissionsAsync,
  RecordingPresets,
  type AudioRecorder
} from "expo-audio";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FormCard } from "@components/FormCard";
import { SectionHeader } from "@components/SectionHeader";
import { MarkdownText } from "@components/MarkdownText";
import { useAppData } from "@contexts/AppDataContext";
import { useAuth } from "@contexts/AuthContext";
import { useTheme } from "@contexts/ThemeContext";
import { getColors, radius, spacing } from "@utils/theme";
import { saveItem, getItem, removeItem, StorageKeys, getLoggingOut } from "@store/storage";
import { api } from "@services/api";
import type { AIChatMessage, AutomationSuggestion, AutomationPlaybook, Activity, AgentRequest } from "@types";
import type { RouteProp } from "@react-navigation/native";
import type { TabParamList } from "@navigation/AppTabs";
import { v4 as uuid } from "uuid";

type Tab = "chat" | "content" | "automation";
type CreatorMode = "blog" | "social" | "prompt" | "image";

// Security: Image validation helper functions for image-to-image uploads
const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_IMAGE_UPLOAD_SIZE = 10 * 1024 * 1024; // 10MB

const getFileExtension = (fileName: string): string => {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1) return '';
  return fileName.substring(lastDot).toLowerCase();
};

const validateImageType = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return ALLOWED_IMAGE_EXTENSIONS.includes(ext);
};

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
};

type PromptTypeOption = "Creative" | "Practical" | "Strategic" | "Fun";
type ToneOption =
  | "Playful"
  | "Visionary"
  | "Confident"
  | "Strategic"
  | "Inspiring"
  | "Humorous"
  | "Sarcastic"
  | "Formal";

type PromptGeneratorOptions = {
  promptType: PromptTypeOption;
  tone: ToneOption;
  subject: string;
  constraints: boolean;
  perspective: boolean;
  style: boolean;
};

type VocabGroup = {
  descriptors: string[];
  verbs: string[];
  transitions: string[];
  closings: string[];
  energizers: string[];
};

type CreatorHistoryEntry = {
  id: string;
  type: CreatorMode;
  tone: string;
  topic: string;
  content: string | string[]; // string for text, string[] for images
  timestamp: string;
};

type AutomationStateSnapshot = {
  selectedCommand: string | null;
  commandPlaybook: AutomationPlaybook | null;
  suggestions: AutomationSuggestion[];
  automationArea: string;
};

const PROMPT_TYPE_OPTIONS: PromptTypeOption[] = ["Creative", "Practical", "Strategic", "Fun"];
const TONE_OPTIONS: ToneOption[] = [
  "Playful",
  "Visionary",
  "Confident",
  "Inspiring",
  "Humorous",
  "Sarcastic",
  "Formal"
];

const VOCAB: Record<string, VocabGroup> = {
  base: {
    descriptors: [
      "focused",
      "actionable",
      "memorable",
      "story-driven",
      "outcome-oriented",
      "value-packed",
      "clear-sighted"
    ],
    verbs: ["map", "outline", "craft", "shape", "surface", "illustrate", "contextualise"],
    transitions: [
      "Next, highlight",
      "Then, clarify",
      "After that, weave in",
      "Follow with",
      "Round out with",
      "Keep momentum with"
    ],
    closings: [
      "Close with a confident call-to-action.",
      "Finish by nudging the reader toward the next best step.",
      "Wrap with a short invitation to engage."
    ],
    energizers: [
      "Keep momentum high.",
      "Maintain a confident rhythm.",
      "Stay concise but vivid."
    ]
  },
  Creative: {
    descriptors: ["imaginative", "expressive", "story-rich", "multi-sensory", "unexpected"],
    verbs: ["dream up", "prototype", "remix", "storyboard", "riff on", "play with"],
    transitions: [
      "Layer in",
      "Surprise with",
      "Invite the reader to explore",
      "Blend in",
      "Tie it together with"
    ],
    closings: [
      "End with a flourish that inspires experimentation.",
      "Finish by sparking curiosity for the next creative move."
    ],
    energizers: [
      "Lean into unusual contrasts.",
      "Keep visuals and emotions intertwined."
    ]
  },
  Practical: {
    descriptors: ["step-by-step", "clear", "efficient", "repeatable", "operations-ready"],
    verbs: ["document", "define", "sequence", "standardise", "catalogue", "bullet out"],
    transitions: [
      "Specify",
      "Detail",
      "Note the exact steps for",
      "Clarify",
      "Underline",
      "Spell out"
    ],
    closings: [
      "Wrap by summarising the repeatable process.",
      "Finish with a checklist-ready recap."
    ],
    energizers: ["Keep instructions crisp and easy to follow."]
  },
  Strategic: {
    descriptors: [
      "strategic",
      "impact-oriented",
      "data-backed",
      "measurable",
      "executive-ready"
    ],
    verbs: [
      "diagnose",
      "benchmark",
      "anticipate",
      "roadmap",
      "orchestrate",
      "quantify"
    ],
    transitions: [
      "Evaluate",
      "Forecast",
      "Align",
      "Detail the risks and opportunities for",
      "Clarify the KPIs for",
      "Surface leading indicators for"
    ],
    closings: [
      "Conclude with next-step recommendations anchored to measurable outcomes.",
      "Finish with a confident POV that signals leadership."
    ],
    energizers: ["Keep the voice decisive and data-aware."]
  },
  Fun: {
    descriptors: ["energetic", "joyful", "buzz-worthy", "high-voltage", "playground-ready"],
    verbs: ["riff on", "hype", "celebrate", "gamify", "spark", "riff with"],
    transitions: [
      "Drop in",
      "Keep the vibe lively with",
      "Add a playful twist by",
      "Keep momentum up by",
      "Wrap the energy with"
    ],
    closings: [
      "End with a call to action that feels like an invitation to join the fun.",
      "Finish by leaving them excited for the next moment."
    ],
    energizers: ["Use upbeat language and short punchy sentences."]
  },
  Playful: {
    descriptors: ["witty", "light-hearted", "cheeky", "sparkly", "bouncy"],
    verbs: ["riff on", "sprinkle", "tease out", "wink at", "juggle", "riff again on"],
    transitions: [
      "Slide into",
      "Throw in a playful nudge about",
      "Keep the tone bright with",
      "Follow up by",
      "Land a punchline with"
    ],
    closings: [
      "Close with a grin-inducing CTA.",
      "Finish with a playful dare or challenge."
    ],
    energizers: ["Keep it breezy and full of flair."]
  },
  Visionary: {
    descriptors: ["future-forward", "transformational", "trailblazing", "elevated", "bold"],
    verbs: ["envision", "reframe", "catalyse", "launch", "project", "architect"],
    transitions: [
      "Project forward to",
      "Reveal the future state of",
      "Clarify the transformative impact of",
      "Illustrate how",
      "Anchor the vision with"
    ],
    closings: [
      "End with a rallying call toward the future you sketched.",
      "Conclude by pointing to the big-picture payoff."
    ],
    energizers: ["Stay bold and confident in the outlook."]
  },
  Inspiring: {
    descriptors: ["soulful", "purpose-led", "uplifting", "human-centred", "encouraging"],
    verbs: ["celebrate", "champion", "spotlight", "encourage", "reassure"],
    transitions: [
      "Share a hopeful example of",
      "Reassure the reader about",
      "Highlight the human impact of",
      "Invite the reader to imagine",
      "Reinforce the emotional payoff from"
    ],
    closings: [
      "Close with a heartfelt, encouraging CTA.",
      "Finish by affirming the reader's role in the story."
    ],
    energizers: ["Keep empathy front-and-centre."]
  },
  Humorous: {
    descriptors: ["tongue-in-cheek", "sharp", "punchy", "irreverent", "wry"],
    verbs: [
      "poke fun at",
      "exaggerate",
      "juxtapose",
      "riff sarcastically",
      "mock gently"
    ],
    transitions: [
      "Spin a funny comparison about",
      "Slide in an unexpected joke around",
      "Punch up the humour by",
      "Point out the irony of",
      "Wrap the gag with"
    ],
    closings: [
      "End with a witty CTA that keeps the joke alive.",
      "Finish with a comedic mic-drop."
    ],
    energizers: ["Keep lines short and punchy."]
  },
  Sarcastic: {
    descriptors: ["biting", "deadpan", "unapologetic", "salty", "ironic"],
    verbs: [
      "skewer",
      "side-eye",
      "overdramatise",
      "underline the irony in",
      "mock"
    ],
    transitions: [
      "Roll your eyes at",
      "Highlight the obvious absurdity of",
      "Pile on the sarcasm with",
      "Pretend to be shocked by",
      "Finish roasting"
    ],
    closings: [
      "Conclude with a sardonic CTA.",
      "End with a line that leaves the reader smirking."
    ],
    energizers: ["Stay dry, keep the sarcasm controlled."]
  },
  Formal: {
    descriptors: [
      "precise",
      "professional",
      "well-structured",
      "evidence-based",
      "authoritative"
    ],
    verbs: ["document", "substantiate", "outline", "corroborate", "triangulate"],
    transitions: [
      "Provide the supporting evidence for",
      "Clarify how",
      "Reference the relevant data behind",
      "Detail the implications for",
      "Summarise the findings related to"
    ],
    closings: [
      "Conclude with a structured summary and recommended next steps.",
      "Finish by documenting explicit follow-up actions."
    ],
    energizers: ["Maintain formal cadence and clean structure."]
  }
};

const TEMPLATE_LIBRARY: string[][] = [
  [
    "{context}",
    "{transitionOne} {pillarOne}.",
    "{transitionTwo} {pillarTwo}.",
    "{transitionThree} {pillarThree}.",
    "{extras}",
    "{closing}"
  ],
  [
    "{context}",
    "{transitionOne} {pillarOne} — keep it {descriptorOne}.",
    "{transitionTwo} {pillarTwo} so the reader sees the path forward.",
    "{bridge}",
    "{closing}"
  ],
  [
    "{context}",
    "{transitionOne} {pillarOne}.",
    "{bridge}",
    "{transitionTwo} {pillarTwo}, and {transitionThree} {pillarThree}.",
    "{closing}"
  ]
];

const TOGGLE_GUIDANCE = {
  constraints:
    "Respect key guardrails, naming any must-follow requirements without dulling energy.",
  perspective:
    "Narrate from the vantage point of a smart, human-aware AI teammate.",
  style: "Mirror the pacing of a design sprint facilitator: fast, collaborative, high-signal."
};

const TYPE_OPENERS: Record<PromptTypeOption, string[]> = {
  Creative: [
    "Imagine yourself as the creative catalyst shaping",
    "Channel a seasoned concept architect while sculpting",
    "Step in as the lead storyteller orchestrating",
    "Guide the creative room as a visionary director for"
  ],
  Practical: [
    "Step into your operations partner mode to systemise",
    "You're the workflow guide documenting",
    "Frame this like a reliable process architect codifying",
    "Act as the dependable playbook builder capturing"
  ],
  Strategic: [
    "Lead like a strategy architect framing",
    "Imagine you're the executive advisor charting",
    "Take on the role of a battle-tested strategist aligning",
    "Approach this as a decisive growth architect steering"
  ],
  Fun: [
    "You're the buzz builder hyping",
    "Think like a momentum booster jump-starting",
    "Show up as the hype curator energising",
    "Step into the spotlight as the vibe setter amplifying"
  ]
};

const TONE_DIRECTIVES: Record<ToneOption, string[]> = {
  Playful: [
    "Keep language bright, witty, and quick on its feet.",
    "Lean into playful contrasts, but stay purposeful."
  ],
  Visionary: [
    "Project confidence in transformative outcomes.",
    "Use future-forward language that feels inevitable."
  ],
  Confident: [
    "Sound decisive and data-aware with measured momentum.",
    "Anchor statements to outcomes, metrics, or milestones."
  ],
  Strategic: [
    "Frame decisions with long-term vision and measurable impact.",
    "Connect tactics to broader business objectives and outcomes."
  ],
  Inspiring: [
    "Stay human-centered and uplifting with every line.",
    "Infuse each section with a sense of shared purpose."
  ],
  Humorous: [
    "Balance wit with clarity—keep the reader smirking yet informed.",
    "Use punchy sentences that land the joke and the point."
  ],
  Sarcastic: [
    "Keep the sarcasm sharp but controlled.",
    "Blend irony with insight to make the truth hit harder."
  ],
  Formal: [
    "Maintain polished, precise phrasing throughout.",
    "Present ideas in a professional cadence with evidence-backed tone."
  ]
};

const OUTPUT_HINTS: Record<PromptTypeOption, string[]> = {
  Creative: [
    "Deliver a concise creative brief ready for immediate ideation.",
    "Return three standout concept angles with supporting cues."
  ],
  Practical: [
    "Deliver a numbered action plan with checkpoints and owners.",
    "Return a structured checklist that teams can follow instantly."
  ],
  Strategic: [
    "Produce a strategic outline with insights, risks, and next steps.",
    "Deliver an executive-ready summary with measurable outcomes."
  ],
  Fun: [
    "Return an energetic campaign blueprint with playful hooks.",
    "Deliver a hype-focused outline with moments engineered for delight."
  ]
};

const BRIDGE_PROMPTS = [
  "Keep the narrative thread tight by looping back to the main objective.",
  "Show how each idea unlocks the next, maintaining forward motion.",
  "Use bridge sentences that connect proof, emotion, and next steps."
];

const sanitize = (value?: string) => (value ? value.trim().replace(/\s+/g, " ") : "");

const capitalise = (value: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : "";

const pickOne = <T,>(items: T[], fallback: T): T =>
  items.length ? items[Math.floor(Math.random() * items.length)] : fallback;

const collectVocab = (promptType: PromptTypeOption, tone: ToneOption): VocabGroup => {
  const base = VOCAB.base;
  const typeVocab = VOCAB[promptType] ?? { descriptors: [], verbs: [], transitions: [], closings: [], energizers: [] };
  const toneVocab = VOCAB[tone] ?? { descriptors: [], verbs: [], transitions: [], closings: [], energizers: [] };

  const merge = <K extends keyof VocabGroup>(key: K): string[] =>
    Array.from(new Set([...base[key], ...typeVocab[key], ...toneVocab[key]]));

  return {
    descriptors: merge("descriptors"),
    verbs: merge("verbs"),
    transitions: merge("transitions"),
    closings: merge("closings"),
    energizers: merge("energizers")
  };
};

const structureWeight = (promptType: PromptTypeOption) => {
  if (promptType === "Strategic" || promptType === "Practical") {
    return 0.8;
  }
  if (promptType === "Creative" || promptType === "Fun") {
    return 0.35;
  }
  return 0.5;
};

const sentence = (value: string) => {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  const normalised = capitalise(trimmed.replace(/[.?!]+$/g, ""));
  return `${normalised}.`;
};

const buildPillars = (
  subject: string,
  descriptors: string[],
  verbs: string[]
) => {
  const descriptorOne = pickOne(descriptors, "focused");
  const descriptorTwo = pickOne(
    descriptors.filter((word) => word !== descriptorOne),
    descriptorOne
  );
  const descriptorThree = pickOne(
    descriptors.filter((word) => word !== descriptorOne && word !== descriptorTwo),
    descriptorTwo
  );

  const verbOne = pickOne(verbs, "outline");
  const verbTwo = pickOne(
    verbs.filter((word) => word !== verbOne),
    "map"
  );
  const verbThree = pickOne(
    verbs.filter((word) => word !== verbOne && word !== verbTwo),
    "highlight"
  );

  const safeSubject = subject || "your core theme";

  return {
    descriptorOne,
    descriptorTwo,
    descriptorThree,
    pillarOne: `${verbOne} the ${descriptorOne} foundation of ${safeSubject}`,
    pillarTwo: `${verbTwo} supporting proof, examples, or contrasts tied to ${safeSubject}`,
    pillarThree: `${verbThree} the outcomes, emotions, or transformations ${safeSubject} should unlock`
  };
};

const CONTEXT_PATTERNS = [
  "Shape {subject} through a {descriptor} lens, keeping the vibe {toneLabel} and the format {typeLabel}.",
  "You're orchestrating {subject} as a {descriptor}, {toneLabel} {typeLabel} storyline—keep momentum {structureHint}.",
  "Frame {subject} with {descriptor} energy, using a {toneLabel} voice to land a standout {typeLabel} experience.",
  "Guide {subject} like a {descriptor}, {toneLabel} {typeLabel} journey while staying {structureHint}.",
  "Spin {subject} into a {descriptor}, {toneLabel} {typeLabel} piece that feels both original and {structureHint}."
];

const buildContextSentence = (
  promptType: PromptTypeOption,
  tone: ToneOption,
  subject: string,
  descriptor: string,
  structured: number
) => {
  const typeLabel = promptType.toLowerCase();
  const toneLabel = tone.toLowerCase();
  const structureHint =
    structured > 0.6
      ? "sharply structured"
      : structured < 0.4
      ? "comfortably free-form"
      : "balanced and flowing";

  const subjectText = subject || "the core theme";
  const pattern = pickOne(CONTEXT_PATTERNS, CONTEXT_PATTERNS[0]);
  return sentence(
    pattern
      .replace("{subject}", subjectText)
      .replace("{descriptor}", descriptor)
      .replace("{toneLabel}", toneLabel)
      .replace("{typeLabel}", typeLabel)
      .replace("{structureHint}", structureHint)
  );
};

const buildExtras = (
  transitions: string[],
  options: Pick<PromptGeneratorOptions, "constraints" | "perspective" | "style">,
  structured: number
) => {
  const extras: string[] = [];
  if (options.constraints) extras.push(TOGGLE_GUIDANCE.constraints);
  if (options.perspective) extras.push(TOGGLE_GUIDANCE.perspective);
  if (options.style) extras.push(TOGGLE_GUIDANCE.style);

  if (structured < 0.5) {
    extras.push(
      pickOne(
        [
          "Drop in a playful comparison if it keeps energy high.",
          "Feel free to riff with quick-fire ideas that still ladder up to the main point."
        ],
        ""
      )
    );
  } else {
    extras.push(
      pickOne(
        [
          "Keep sections tight: introduction, insight, recommendation, next step.",
          "Signal data or proof sources to build trust."
        ],
        ""
      )
    );
  }

  const filtered = extras.filter(Boolean);
  if (!filtered.length) return "";
  const transition = pickOne(transitions, "Then");
  return capitalise(`${transition} ${filtered.join(" ")}`);
};

const generatePromptText = ({
  promptType,
  tone,
  subject,
  constraints,
  perspective,
  style
}: PromptGeneratorOptions) => {
  const cleanedSubject = sanitize(subject);
  const vocab = collectVocab(promptType, tone);
  const structured = structureWeight(promptType);
  const template = pickOne(TEMPLATE_LIBRARY, TEMPLATE_LIBRARY[0]);

  const transitions = [...vocab.transitions];
  const transitionOne = pickOne(transitions, "Start with");
  const transitionTwo = pickOne(
    transitions.filter((value) => value !== transitionOne),
    "Then"
  );
  const transitionThree = pickOne(
    transitions.filter((value) => value !== transitionOne && value !== transitionTwo),
    "Finally"
  );

  const pillars = buildPillars(cleanedSubject, vocab.descriptors, vocab.verbs);
  const context = buildContextSentence(
    promptType,
    tone,
    cleanedSubject,
    pillars.descriptorOne,
    structured
  );
  const extras = buildExtras(vocab.transitions, { constraints, perspective, style }, structured);

  const bridge = capitalise(
    pickOne(BRIDGE_PROMPTS, "Ensure the narrative flows naturally.")
  );
  const closing = pickOne(vocab.closings, "Finish with a confident CTA.");

  const opener = pickOne(
    TYPE_OPENERS[promptType] ?? ["You're the trusted collaborator guiding"],
    "You're the trusted collaborator guiding"
  );
  const toneDirective = pickOne(
    TONE_DIRECTIVES[tone] ?? [`Maintain a ${tone.toLowerCase()} voice.`],
    `Maintain a ${tone.toLowerCase()} voice.`
  );
  const output = pickOne(
    OUTPUT_HINTS[promptType] ?? ["Deliver a concise response ready to deploy."],
    "Deliver a concise response ready to deploy."
  );

  const instructions: (string | null)[] = [
    sentence(`${opener} ${cleanedSubject || "this initiative"}`),
    sentence(`${transitionOne} ${pillars.pillarOne}`),
    sentence(`${transitionTwo} ${pillars.pillarTwo}`),
    sentence(`${transitionThree} ${pillars.pillarThree}`),
    sentence(bridge),
    extras ? sentence(extras) : null,
    sentence(toneDirective),
    sentence(output),
    sentence(closing)
  ];

  return instructions.filter(Boolean).join(" ");
};

const formatGeneratedText = (value: string) =>
  value
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`/g, "")
    .trim();

type AIScreenProps = {
  route: RouteProp<TabParamList, "AI">;
};

type ChatListItem = AIChatMessage & { _key: string };

// RippleButton Component with animated circular ripple effect
interface RippleButtonProps {
  onPress: () => void;
  style?: any;
  children: React.ReactNode;
  disabled?: boolean;
}

const RippleButton: React.FC<RippleButtonProps> = ({ onPress, style, children, disabled }) => {
  const scale = React.useRef(new Animated.Value(0)).current;
  const opacity = React.useRef(new Animated.Value(0.6)).current;
  const [rippleVisible, setRippleVisible] = React.useState(false);

  const handlePress = () => {
    if (disabled) return;
    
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
      disabled={disabled}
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

// Voice Waves Animation Component
const VoiceWaves = ({ styles }: { styles: ReturnType<typeof createStyles> }) => {
  const wave1 = useRef(new Animated.Value(4)).current;
  const wave2 = useRef(new Animated.Value(4)).current;
  const wave3 = useRef(new Animated.Value(4)).current;
  const anim1Ref = useRef<Animated.CompositeAnimation | null>(null);
  const anim2Ref = useRef<Animated.CompositeAnimation | null>(null);
  const anim3Ref = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    const animateWave = (wave: Animated.Value, delay: number) => {
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(wave, {
            toValue: 12,
            duration: 400,
            useNativeDriver: false, // height animation doesn't support native driver
          }),
          Animated.timing(wave, {
            toValue: 4,
            duration: 400,
            useNativeDriver: false,
          }),
        ])
      );
    };

    anim1Ref.current = animateWave(wave1, 0);
    anim2Ref.current = animateWave(wave2, 150);
    anim3Ref.current = animateWave(wave3, 300);

    anim1Ref.current.start();
    anim2Ref.current.start();
    anim3Ref.current.start();

    return () => {
      anim1Ref.current?.stop();
      anim2Ref.current?.stop();
      anim3Ref.current?.stop();
    };
  }, [wave1, wave2, wave3]);

  return (
    <View style={styles.voiceWavesContainer}>
      <Animated.View 
        style={[
          styles.voiceWave, 
          { height: wave1 }
        ]} 
      />
      <Animated.View 
        style={[
          styles.voiceWave, 
          { height: wave2 }
        ]} 
      />
      <Animated.View 
        style={[
          styles.voiceWave, 
          { height: wave3 }
        ]} 
      />
    </View>
  );
};

// Typing Indicator Component
const TypingIndicator = ({ styles }: { styles: ReturnType<typeof createStyles> }) => {
  const dot1 = useRef(new Animated.Value(0.4)).current;
  const dot2 = useRef(new Animated.Value(0.4)).current;
  const dot3 = useRef(new Animated.Value(0.4)).current;
  const anim1Ref = useRef<Animated.CompositeAnimation | null>(null);
  const anim2Ref = useRef<Animated.CompositeAnimation | null>(null);
  const anim3Ref = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    const animateDot = (dot: Animated.Value, delay: number) => {
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(dot, {
            toValue: 1,
            duration: 400,
            useNativeDriver: true
          }),
          Animated.timing(dot, {
            toValue: 0.4,
            duration: 400,
            useNativeDriver: true
          })
        ])
      );
    };

    anim1Ref.current = animateDot(dot1, 0);
    anim2Ref.current = animateDot(dot2, 200);
    anim3Ref.current = animateDot(dot3, 400);

    anim1Ref.current.start();
    anim2Ref.current.start();
    anim3Ref.current.start();

    return () => {
      anim1Ref.current?.stop();
      anim2Ref.current?.stop();
      anim3Ref.current?.stop();
    };
  }, [dot1, dot2, dot3]);

  return (
    <View style={styles.typingIndicator}>
      <Animated.View key="dot1" style={[styles.typingDot, { opacity: dot1 }]} />
      <Animated.View key="dot2" style={[styles.typingDot, styles.typingDotDelay1, { opacity: dot2 }]} />
      <Animated.View key="dot3" style={[styles.typingDot, styles.typingDotDelay2, { opacity: dot3 }]} />
    </View>
  );
};

// Helper function to get user-specific AI chat storage key (same as in AppDataContext)
const getUserChatStorageKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.AI_CHAT; // Fallback to default key if no user email
  }
  // Use email to create user-specific key (sanitize email for storage key)
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.AI_CHAT}:${sanitizedEmail}`;
};

const getUserCreatorHistoryKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.CREATOR_HISTORY;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.CREATOR_HISTORY}:${sanitizedEmail}`;
};

const getUserCreatorHistoryClearedKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return `${StorageKeys.CREATOR_HISTORY}:cleared`;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.CREATOR_HISTORY}:cleared:${sanitizedEmail}`;
};

const getUserAutomationStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.AUTOMATION_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.AUTOMATION_STATE}:${sanitizedEmail}`;
};

const getUserCreatorContentStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.CREATOR_CONTENT_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.CREATOR_CONTENT_STATE}:${sanitizedEmail}`;
};

// Helper functions for UI state persistence
const getUserAIChatUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.AI_CHAT_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.AI_CHAT_UI_STATE}:${sanitizedEmail}`;
};

const getUserCreatorUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.CREATOR_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.CREATOR_UI_STATE}:${sanitizedEmail}`;
};

const getUserAutomateUIStateKey = (userEmail?: string | null): string => {
  if (!userEmail) {
    return StorageKeys.AUTOMATE_UI_STATE;
  }
  const sanitizedEmail = userEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${StorageKeys.AUTOMATE_UI_STATE}:${sanitizedEmail}`;
};

// Types for UI state
type AIChatUIState = {
  input: string;
  typingMessages: string[]; // Convert Set to array for storage
  isTyping: boolean;
  scrollOffset?: number; // Scroll position
};

type CreatorUIState = {
  contentType: CreatorMode;
  tone: string;
  topic: string;
  promptType: string;
  promptTone: string;
  promptObjective: string;
  includeConstraint: boolean;
  includePerspective: boolean;
  includeStyle: boolean;
};

type AutomateUIState = {
  automationArea: string; // Already stored, but keeping for consistency
  // Add other input fields if they exist
};

type CreatorContentState = {
  textOutputs: Record<Exclude<CreatorMode, "image">, string>;
  imageOutputs: string[];
  promptResult: string | null;
  imageLoadStates: Record<string, boolean>;
  imageLocalUris: Record<string, string>;
};

const AIScreen: React.FC<AIScreenProps> = ({ route }) => {
  const { user, token } = useAuth();
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();
  const screenHeight = Dimensions.get("window").height;
  const screenWidth = Dimensions.get("window").width;
  const isSmallScreen = screenHeight <= 800; // iPhone 6 and smaller devices
  // Detect iPad Pro 13-inch (largest iPad) - screen height >= 1024 in portrait or width >= 1366 in landscape
  const isIPadPro13 = Platform.OS === "ios" && (screenHeight >= 1024 || screenWidth >= 1366);
  // Detect iPhone 11 Pro Max (1242 × 2688px = 414 × 896 points) - only in Assistant section
  const isIPhone11ProMax = Platform.OS === "ios" && ((screenWidth === 414 && screenHeight === 896) || (screenWidth === 896 && screenHeight === 414));
  // Detect iPhone 6S and 7 only (375 × 667 points) - 4.7 inch display (exclude iPhone 8)
  // Note: iPhone 8 also has 375x667, but we need to exclude it. We'll use a more specific check.
  // iPhone 6S and 7 have specific characteristics we can detect, but for simplicity, 
  // we'll use screen dimensions. iPhone 8 has the same dimensions, so we need to be careful.
  // Actually, since user specifically said 6S and 7 only, we'll keep the dimension check
  // but note that iPhone 8 also matches. However, user said "6s and 7" so we'll proceed.
  // For now, we'll use the dimension check and assume it's for 6S/7 devices.
  const isIPhone67 = Platform.OS === "ios" && screenWidth === 375 && screenHeight === 667;
  const {
    aiChatMessages,
    fetchChatMessages,
    sendChatMessage,
    sendVoiceMessage,
    generateContent,
    generateImages,
    generatePrompt,
    generateAutomationPlaybook,
    requestAutomationSuggestions,
    pushNotification,
    appendProjectHistory,
    appendToolHistory,
    cacheVersion
  } = useAppData();
  const [activeTab, setActiveTab] = useState<Tab>(route.params?.tab ?? "chat");
  const activeTabRef = useRef<Tab>(route.params?.tab ?? "chat");
  const creatorTypeRef = useRef<CreatorMode>("blog");
  const hasFetchedInitialRef = useRef(false);
  const isRestoringScrollRef = useRef(false);
  const shouldAutoScrollRef = useRef(true);
  const [input, setInput] = useState("");
  const [inputLanguage, setInputLanguage] = useState<"en" | "ar">("en"); // Track keyboard language for placeholder
  const [lastUsedLanguage, setLastUsedLanguage] = useState<"en" | "ar">("en"); // Remember last language used (from typing or messages)
  const lastUsedLanguageRef = useRef<"en" | "ar">("en"); // Keep ref for immediate updates without re-renders
  const [contentType, setContentType] = useState<CreatorMode>("blog");
  const [tone, setTone] = useState("");
  const [topic, setTopic] = useState("");
  const [textOutputs, setTextOutputs] = useState<Record<Exclude<CreatorMode, "image">, string>>({
    blog: "",
    social: "",
    prompt: ""
  });
  const [promptType, setPromptType] = useState("");
  const [promptTone, setPromptTone] = useState("");
  const [promptObjective, setPromptObjective] = useState("");
  const [includeConstraint, setIncludeConstraint] = useState(true);
  const [includePerspective, setIncludePerspective] = useState(true);
  const [includeStyle, setIncludeStyle] = useState(true);
  const [promptResult, setPromptResult] = useState<string | null>(null);
  const [showInfoTooltip, setShowInfoTooltip] = useState(false);
  const [imageOutputs, setImageOutputs] = useState<string[]>([]);
  const [uploadedImageUri, setUploadedImageUri] = useState<string | null>(null);
  const [downloadingImage, setDownloadingImage] = useState<string | null>(null);
  const [selectedCommand, setSelectedCommand] = useState<string | null>(null);
  const [commandLoading, setCommandLoading] = useState(false);
  const [commandPlaybook, setCommandPlaybook] = useState<AutomationPlaybook | null>(null);
  const [automationArea, setAutomationArea] = useState("");
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  // Animated arrow for playbook placeholder
  const arrowBounceAnim = useRef(new Animated.Value(0)).current;
  const [suggestions, setSuggestions] = useState<AutomationSuggestion[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [agentSummary, setAgentSummary] = useState("");
  const [agentUseCase, setAgentUseCase] = useState("");
  const [agentContact, setAgentContact] = useState("");
  const [imageLoadStates, setImageLoadStates] = useState<Record<string, boolean>>({});
  const [imageLocalUris, setImageLocalUris] = useState<Record<string, string>>({});
  const [creatorHistory, setCreatorHistory] = useState<CreatorHistoryEntry[]>([]);
  // expo-audio recorder hook - manages lifecycle automatically
  // Using HIGH_QUALITY preset
  const audioRecorder = useAudioRecorder(
    {
      ...RecordingPresets.HIGH_QUALITY,
      ios: {
        ...RecordingPresets.HIGH_QUALITY.ios,
      },
      android: {
        ...RecordingPresets.HIGH_QUALITY.android,
      },
    },
    (status) => {
      // Status listener for recording updates
      // Recording state is managed manually via setIsRecording in start/stop functions
      if (__DEV__) {
        console.log('Recording status:', status);
      }
    }
  );

  const [isRecording, setIsRecording] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const lastPlayedAudioIdRef = useRef<string | null>(null);
  const initialVoiceMessageIdsRef = useRef<Set<string>>(new Set());
  const recordingAnimation = useRef(new Animated.Value(1)).current;

  const cleanupCachedImages = useCallback(async () => {
    if (imageCachePathsRef.current.length === 0) return;
    await Promise.all(
      imageCachePathsRef.current.map((path) =>
        FileSystem.deleteAsync(path, { idempotent: true }).catch(() => undefined)
      )
    );
    imageCachePathsRef.current = [];
  }, []);

  const primeImageCache = useCallback(async (uris: string[]) => {
    if (Platform.OS === "web" || uris.length === 0) {
      setImageLocalUris({});
      return;
    }
    const baseDir = (FileSystem.cacheDirectory ?? FileSystem.documentDirectory) ?? null;
    if (!baseDir) {
      setImageLocalUris({});
      return;
    }
    const normalizedDir = baseDir.endsWith("/") ? baseDir : `${baseDir}/`;
    const cachedEntries = await Promise.all(
      uris.map(async (remoteUri) => {
        try {
          // Validate that remoteUri is a valid string URL
          if (!remoteUri || typeof remoteUri !== 'string' || remoteUri.trim() === '') {
            console.warn("Invalid remote URI for caching", { remoteUri });
            return null;
          }
          
          // Handle data URLs (base64 from image-to-image)
          if (remoteUri.startsWith('data:image/')) {
            try {
              // Extract base64 data from data URL
              const base64Data = remoteUri.split(',')[1];
              if (!base64Data) {
                console.warn("Invalid data URL format", { remoteUri: remoteUri.substring(0, 50) });
                return null;
              }
              
              const fileName = `infinet-visual-cache-${Date.now()}-${Math.floor(Math.random() * 100000)}.png`;
              const targetUri = `${normalizedDir}${fileName}`;
              
              // Write base64 data to file
              await FileSystem.writeAsStringAsync(targetUri, base64Data, {
                encoding: FileSystem.EncodingType.Base64,
              });
              
              imageCachePathsRef.current.push(targetUri);
              return [remoteUri, targetUri] as const;
            } catch (error) {
              console.warn("Failed to cache data URL image", { error });
              return null;
            }
          }
          
          // Handle HTTP/HTTPS URLs
          if (remoteUri.startsWith('http://') || remoteUri.startsWith('https://')) {
            const fileName = `infinet-visual-cache-${Date.now()}-${Math.floor(Math.random() * 100000)}.png`;
            const targetUri = `${normalizedDir}${fileName}`;
            const result = await FileSystem.downloadAsync(remoteUri, targetUri);
            imageCachePathsRef.current.push(result.uri);
            return [remoteUri, result.uri] as const;
          }
          
          console.warn("Remote URI is not a valid HTTP/HTTPS URL or data URL", { remoteUri: remoteUri.substring(0, 50) });
          return null;
        } catch (error) {
          console.warn("Failed to cache generated image", { remoteUri, error });
          return null;
        }
      })
    );
    
    // Merge new cached images with existing ones (don't replace)
    const newLocalUris: Record<string, string> = {};
    const newLoadStates: Record<string, boolean> = {};
    
    cachedEntries.forEach((entry) => {
      if (entry) {
        newLocalUris[entry[0]] = entry[1]; // Add new mappings
        newLoadStates[entry[0]] = true; // Mark as loaded immediately since we just cached it
      }
    });
    
    // Update state atomically
    setImageLocalUris((prev) => ({ ...prev, ...newLocalUris }));
    setImageLoadStates((prev) => ({ ...prev, ...newLoadStates }));
    
    // Note: State persistence is handled by the useEffect that watches imageLoadStates and imageLocalUris
    // No need to call persistCreatorContentState here as it will be triggered automatically
  }, []);

  useEffect(() => {
    return () => {
      cleanupCachedImages().catch(() => undefined);
    };
  }, [cleanupCachedImages]);

  const flatListRef = useRef<FlatList<ChatListItem>>(null);
  const automationScrollRef = useRef<ScrollView>(null);
  const contentScrollRef = useRef<ScrollView>(null);
  const placeholderColor = `${colors.textSecondary}80`;
  const [typingMessages, setTypingMessages] = useState<Set<string>>(new Set());
  const [displayedTexts, setDisplayedTexts] = useState<Record<string, string>>({});
  const [isTyping, setIsTyping] = useState(false);
  const greetingShownRef = useRef(false);
  const GREETING_MESSAGE = "Hi! I'm your InfiNet AI Assistant — ask me anything.";
  const imageCachePathsRef = useRef<string[]>([]);

  // Helper function to restore image load states for history images
  // This ensures history images use cached files and are marked as loaded
  const restoreHistoryImageStates = useCallback(async (history: CreatorHistoryEntry[]) => {
    const imageUris: string[] = [];
    history.forEach(entry => {
      if (entry.type === 'image' && Array.isArray(entry.content)) {
        imageUris.push(...entry.content);
      }
    });
    
    if (imageUris.length > 0) {
      // Load stored state to get imageLocalUris mappings
      try {
        const key = getUserCreatorContentStateKey(user?.email);
        const stored = await getItem<CreatorContentState>(key);
        const storedLocalUris = stored?.imageLocalUris || {};
        
        // Use functional updates to access current state (set by loadCreatorContentState)
        setImageLocalUris((currentLocalUris) => {
          setImageLoadStates((currentLoadStates) => {
            // Verify cached files exist using both current and stored mappings
            const verifiedUris: Record<string, string> = {};
            const verifiedLoadStates: Record<string, boolean> = {};
            
            // Process synchronously first - check current state
            imageUris.forEach((uri) => {
              // If already loaded in current state, preserve it
              if (currentLoadStates[uri]) {
                verifiedLoadStates[uri] = true;
                if (currentLocalUris[uri]) {
                  verifiedUris[uri] = currentLocalUris[uri];
                }
              }
            });
            
            // Then verify stored mappings asynchronously
            Promise.all(
              imageUris.map(async (uri) => {
                // Skip if already verified from current state
                if (verifiedLoadStates[uri]) return;
                
                try {
                  // Check stored state
                  const storedLocalUri = storedLocalUris[uri];
                  if (storedLocalUri) {
                    const fileInfo = await FileSystem.getInfoAsync(storedLocalUri);
                    if (fileInfo.exists) {
                      verifiedUris[uri] = storedLocalUri;
                      verifiedLoadStates[uri] = true;
                      return;
                    }
                  }
                  
                  // If no mapping or file doesn't exist, mark as not loaded
                  verifiedLoadStates[uri] = false;
                } catch (error) {
                  // Error checking file, mark as not loaded
                  verifiedLoadStates[uri] = false;
                }
              })
            ).then(() => {
              // Update state atomically - MERGE with existing state (don't replace)
              setImageLocalUris((prev) => {
                const merged = { ...prev };
                Object.entries(verifiedUris).forEach(([uri, localUri]) => {
                  merged[uri] = localUri;
                });
                return merged;
              });
              
              setImageLoadStates((prev) => {
                const merged = { ...prev };
                Object.entries(verifiedLoadStates).forEach(([uri, loaded]) => {
                  // Only update if not already set to true (preserve existing true states)
                  if (!(uri in merged) || !merged[uri]) {
                    merged[uri] = loaded;
                  }
                });
                return merged;
              });
              
              // Prime cache for images that weren't verified (don't have cached files)
              const uncachedUris = imageUris.filter(uri => !verifiedUris[uri] && !verifiedLoadStates[uri]);
              if (uncachedUris.length > 0) {
                primeImageCache(uncachedUris).catch(() => undefined);
              }
            }).catch(() => {
              // If verification fails, just prime cache for images not already loaded
              const uncachedUris = imageUris.filter(uri => !currentLoadStates[uri]);
              if (uncachedUris.length > 0) {
                primeImageCache(uncachedUris).catch(() => undefined);
              }
            });
            
            return currentLoadStates; // Return current state immediately
          });
          return currentLocalUris; // Return current state immediately
        });
      } catch (error) {
        // If loading stored state fails, use functional update to check current state
        setImageLoadStates((currentLoadStates) => {
          const uncachedUris = imageUris.filter(uri => !currentLoadStates[uri]);
          if (uncachedUris.length > 0) {
            primeImageCache(uncachedUris).catch(() => undefined);
          }
          return currentLoadStates;
        });
      }
    }
  }, [primeImageCache, user?.email]);

  const loadCreatorHistory = useCallback(async () => {
    try {
      if (!user?.email) return;
      
      const clearedKey = getUserCreatorHistoryClearedKey(user?.email);
      const isCleared = await getItem<boolean>(clearedKey);
      
      // Check local storage first - if there are entries, load them (they're new entries added after clear)
      const key = getUserCreatorHistoryKey(user?.email);
      const localStored = await getItem<CreatorHistoryEntry[]>(key);
      
      if (localStored && localStored.length > 0) {
        // If we have local entries, use them (they're new entries added after clear)
        setCreatorHistory(localStored);
        // Reset cleared flag since we have new entries
        await removeItem(clearedKey);
        // Restore load states for history images
        await restoreHistoryImageStates(localStored);
        return;
      }
      
      // If cache was cleared and no local entries, honor the cleared flag
      if (isCleared) {
        setCreatorHistory([]);
        return;
      }
      
      // Try to fetch from server first
      const serverResponse = await api.getCreatorHistory(25, token ?? null);
      if (serverResponse.ok && serverResponse.data?.history) {
        const serverHistory = serverResponse.data.history.map((h: any): CreatorHistoryEntry => {
          // Map server data to CreatorHistoryEntry type
          const contentType = h.contentType || 'blog';
          const content = h.imageUrls && h.imageUrls.length > 0 
            ? h.imageUrls 
            : (h.generatedContent || '');
          
          return {
            id: h.id,
            type: contentType as CreatorMode,
            topic: h.topic || '',
            tone: h.tone || '',
            content: content,
            timestamp: h.timestamp
          };
        });
        setCreatorHistory(serverHistory);
        // Save to local storage as backup
        await saveItem(key, serverHistory);
        // Reset cleared flag now that fresh data exists
        await removeItem(clearedKey);
        
        // Restore load states for history images
        await restoreHistoryImageStates(serverHistory);
      } else {
        // Fallback to local storage
        const stored = await getItem<CreatorHistoryEntry[]>(key);
        setCreatorHistory(stored ?? []);
        if (stored && stored.length > 0) {
          await restoreHistoryImageStates(stored);
        }
      }
    } catch (error) {
      console.warn("Failed to load creator history", error);
      // Fallback to local storage
      if (user?.email) {
        const key = getUserCreatorHistoryKey(user?.email);
        const stored = await getItem<CreatorHistoryEntry[]>(key);
        setCreatorHistory(stored ?? []);
        if (stored && stored.length > 0) {
          await restoreHistoryImageStates(stored);
        }
      } else {
        setCreatorHistory([]);
      }
    }
  }, [user?.email, token, restoreHistoryImageStates]);

  useEffect(() => {
    loadCreatorHistory().catch(() => undefined);
  }, [loadCreatorHistory]);

  // Load Creator Content State (text outputs, images, prompt result, image states)
  const loadCreatorContentState = useCallback(async () => {
    try {
      const key = getUserCreatorContentStateKey(user?.email);
      const stored = await getItem<CreatorContentState>(key);
      if (stored) {
        setTextOutputs(stored.textOutputs ?? { blog: "", social: "", prompt: "" });
        setPromptResult(stored.promptResult ?? null);
        setImageOutputs(stored.imageOutputs ?? []);
        
        // Build correct imageLoadStates - use stored states as base, then verify files
        // IMPORTANT: Start with stored.imageLoadStates to preserve previous load states
        const restoredImageLoadStates: Record<string, boolean> = { ...(stored.imageLoadStates || {}) };
        
        // Verify cached image files exist and restore imageLocalUris
        // IMPORTANT: Restore ALL stored imageLocalUris, not just current outputs
        // This ensures history images are also marked as loaded
        if (stored.imageLocalUris && Object.keys(stored.imageLocalUris).length > 0) {
          const verifiedUris: Record<string, string> = {};
          await Promise.all(
            Object.entries(stored.imageLocalUris).map(async ([remoteUri, localUri]) => {
              try {
                const fileInfo = await FileSystem.getInfoAsync(localUri);
                if (fileInfo.exists) {
                  verifiedUris[remoteUri] = localUri;
                  // Mark as loaded immediately for instant display (for ALL images, including history)
                  restoredImageLoadStates[remoteUri] = true;
                } else {
                  // File doesn't exist - only mark as false if it wasn't already true
                  // Preserve existing true states (might be loading from remote)
                  if (!(remoteUri in restoredImageLoadStates) || !restoredImageLoadStates[remoteUri]) {
                    restoredImageLoadStates[remoteUri] = false;
                  }
                }
              } catch (error) {
                console.warn("Cached image file not found, will re-cache", { localUri, error });
                // Only mark as false if it wasn't already true
                if (!(remoteUri in restoredImageLoadStates) || !restoredImageLoadStates[remoteUri]) {
                  restoredImageLoadStates[remoteUri] = false;
                }
              }
            })
          );
          setImageLocalUris(verifiedUris);
          
          // For any image outputs that don't have verified URIs, preserve existing state or mark as not loaded
          stored.imageOutputs.forEach(uri => {
            if (!(uri in restoredImageLoadStates)) {
              restoredImageLoadStates[uri] = false;
            }
          });
          
          // Set imageLoadStates all at once with verified states
          // This includes ALL images from stored.imageLocalUris (history + current)
          setImageLoadStates(restoredImageLoadStates);
          
          // Re-cache missing images in background (only current outputs)
          const missingUris = stored.imageOutputs.filter(uri => !verifiedUris[uri]);
          if (missingUris.length > 0) {
            primeImageCache(missingUris).catch(() => undefined);
          }
        } else if (stored.imageOutputs && stored.imageOutputs.length > 0) {
          // No cached URIs - mark all as not loaded, then prime cache
          stored.imageOutputs.forEach(uri => {
            restoredImageLoadStates[uri] = false;
          });
          setImageLoadStates(restoredImageLoadStates);
          
          // Prime cache for all images
          primeImageCache(stored.imageOutputs).catch(() => undefined);
        } else {
          // No images to restore
          setImageLoadStates({});
        }
      }
    } catch (error) {
      console.warn("Failed to load Creator Content State", error);
    }
  }, [user?.email, primeImageCache]);

  // Persist Creator Content State (debounced)
  const persistCreatorContentState = useCallback(async () => {
    try {
      const state: CreatorContentState = {
        textOutputs,
        imageOutputs,
        promptResult,
        imageLoadStates,
        imageLocalUris
      };
      const key = getUserCreatorContentStateKey(user?.email);
      await saveItem(key, state);
    } catch (error) {
      console.warn("Failed to persist Creator Content State", error);
    }
  }, [textOutputs, imageOutputs, promptResult, imageLoadStates, imageLocalUris, user?.email]);

  // Load Creator Content State on mount and when user changes (regardless of active tab)
  // This ensures images are available immediately after app restart, even if user is on a different tab
  useEffect(() => {
    // Small delay to ensure cacheVersion effect doesn't interfere
    setTimeout(() => {
      loadCreatorContentState().catch(() => undefined);
    }, 100);
  }, [loadCreatorContentState, user?.email]);

  // Also load when switching to content tab (in case it wasn't loaded on mount)
  useEffect(() => {
    if (activeTab === "content") {
      // Small delay to ensure cacheVersion effect doesn't interfere
      setTimeout(() => {
        loadCreatorContentState().catch(() => undefined);
      }, 100);
    }
  }, [loadCreatorContentState, activeTab]);

  // Persist Creator Content State (debounced) whenever it changes
  // Also persist when leaving content tab to ensure data is saved
  useEffect(() => {
    if (activeTab !== "content") {
      // If we're leaving the content tab, persist immediately to save state
      persistCreatorContentState().catch(() => undefined);
      return;
    }
    const timeoutId = setTimeout(() => {
      persistCreatorContentState().catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [textOutputs, imageOutputs, promptResult, imageLoadStates, imageLocalUris, activeTab, persistCreatorContentState]);

  useEffect(() => {
    if (!promptResult) {
      const latestPrompt = creatorHistory.find((entry) => entry.type === "prompt");
      if (latestPrompt) {
        const promptContent = Array.isArray(latestPrompt.content) 
          ? latestPrompt.content.join("\n") 
          : latestPrompt.content;
        setPromptResult(promptContent);
        setTextOutputs((prev) => ({
          ...prev,
          prompt: promptContent
        }));
      }
    }
  }, [creatorHistory, promptResult]);

  const persistCreatorHistoryEntry = useCallback(
    async (entry: CreatorHistoryEntry) => {
      // Sync with server first
      try {
        // Map CreatorHistoryEntry to server format
        const isImageContent = Array.isArray(entry.content);
        const imageUrls = isImageContent ? entry.content : undefined;
        const generatedContent = !isImageContent ? (entry.content as string) : undefined;
        
        await api.submitCreatorHistory({
          id: entry.id,
          contentType: entry.type,
          topic: entry.topic,
          tone: entry.tone,
          style: undefined, // Not in CreatorHistoryEntry type
          prompt: undefined, // Not in CreatorHistoryEntry type
          generatedContent: generatedContent,
          imageUrls: imageUrls,
          timestamp: entry.timestamp,
          userId: user?.id,
          userEmail: user?.email
        }, token ?? null);
      } catch (error) {
        // Server sync failed, but continue with local storage
        console.warn('Failed to sync creator history to server:', error);
      }
      
      // Update local state and storage
      setCreatorHistory((prev) => {
        const next = [entry, ...prev].slice(0, 50);
        const key = getUserCreatorHistoryKey(user?.email);
        saveItem(key, next).catch(() => undefined);
        // Reset cleared flag since we're adding new entries
        if (user?.email) {
          const clearedKey = getUserCreatorHistoryClearedKey(user.email);
          removeItem(clearedKey).catch(() => undefined);
        }
        return next;
      });
    },
    [user?.email, user?.id, token]
  );

  useEffect(() => {
    const loadAutomationState = async () => {
      try {
        const key = getUserAutomationStateKey(user?.email);
        const stored = await getItem<AutomationStateSnapshot>(key);
        if (stored) {
          setSelectedCommand(stored.selectedCommand);
          setCommandPlaybook(stored.commandPlaybook);
          setSuggestions(stored.suggestions ?? []);
          setAutomationArea(stored.automationArea ?? "");
        }
      } catch (error) {
        console.warn("Failed to load automation state", error);
      }
    };
    loadAutomationState().catch(() => undefined);
  }, [user?.email]);

  // Load AI Chat UI state (input, typing indicator, scroll position)
  useEffect(() => {
    const loadAIChatUIState = async () => {
      try {
        const key = getUserAIChatUIStateKey(user?.email);
        const stored = await getItem<AIChatUIState>(key);
        if (stored) {
          // Restore input text
          if (stored.input) {
            setInput(stored.input);
          }
          setTypingMessages(new Set(stored.typingMessages ?? []));
          setIsTyping(stored.isTyping ?? false);
          
          // Restore scroll position - set flag to prevent auto-scroll
          if (stored.scrollOffset !== undefined && stored.scrollOffset > 0) {
            isRestoringScrollRef.current = true;
            shouldAutoScrollRef.current = false;
            
            // Wait for FlatList to render and measure content
            const restoreScroll = () => {
              if (flatListRef.current) {
                flatListRef.current.scrollToOffset({ 
                  offset: stored.scrollOffset!, 
                  animated: false 
                });
                // Reset flags after restoration
                setTimeout(() => {
                  isRestoringScrollRef.current = false;
                  shouldAutoScrollRef.current = true;
                }, 1000);
              } else {
                // Retry if FlatList not ready
                setTimeout(restoreScroll, 100);
              }
            };
            
            // Wait for messages to load first
            setTimeout(restoreScroll, 800);
          } else {
            // No saved scroll position - allow auto-scroll to bottom
            shouldAutoScrollRef.current = true;
          }
        } else {
          // No saved state - allow auto-scroll to bottom
          shouldAutoScrollRef.current = true;
        }
      } catch (error) {
        console.warn("Failed to load AI Chat UI state", error);
        shouldAutoScrollRef.current = true;
      }
    };
    if (activeTab === "chat") {
      // Small delay to ensure cacheVersion effect doesn't interfere
      setTimeout(() => {
        loadAIChatUIState().catch(() => undefined);
      }, 100);
    }
  }, [user?.email, activeTab]);

  // Track scroll position for AI Chat
  const [chatScrollOffset, setChatScrollOffset] = useState<number>(0);
  const [showScrollToBottom, setShowScrollToBottom] = useState<boolean>(false);
  const chatListHeightRef = useRef<number>(0);
  const previousContentHeightRef = useRef<number>(0);

  // Persist AI Chat UI state (debounced)
  useEffect(() => {
    if (activeTab !== "chat") return;
    const timeoutId = setTimeout(() => {
      const state: AIChatUIState = {
        input,
        typingMessages: Array.from(typingMessages),
        isTyping,
        scrollOffset: chatScrollOffset
      };
      const key = getUserAIChatUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [input, typingMessages, isTyping, chatScrollOffset, activeTab, user?.email]);

  // Load Creator UI state (input fields, active tab)
  useEffect(() => {
    const loadCreatorUIState = async () => {
      try {
        const key = getUserCreatorUIStateKey(user?.email);
        const stored = await getItem<CreatorUIState>(key);
        if (stored) {
          setContentType(stored.contentType ?? "blog");
          setTone(stored.tone ?? "");
          setTopic(stored.topic ?? "");
          setPromptType(stored.promptType ?? "");
          setPromptTone(stored.promptTone ?? "");
          setPromptObjective(stored.promptObjective ?? "");
          setIncludeConstraint(stored.includeConstraint ?? true);
          setIncludePerspective(stored.includePerspective ?? true);
          setIncludeStyle(stored.includeStyle ?? true);
        }
      } catch (error) {
        console.warn("Failed to load Creator UI state", error);
      }
    };
    if (activeTab === "content") {
      // Small delay to ensure cacheVersion effect doesn't interfere
      setTimeout(() => {
        loadCreatorUIState().catch(() => undefined);
      }, 100);
    }
  }, [user?.email, activeTab]);

  // Persist Creator UI state (debounced)
  useEffect(() => {
    if (activeTab !== "content") return;
    const timeoutId = setTimeout(() => {
      const state: CreatorUIState = {
        contentType,
        tone,
        topic,
        promptType,
        promptTone,
        promptObjective,
        includeConstraint,
        includePerspective,
        includeStyle
      };
      const key = getUserCreatorUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [contentType, tone, topic, promptType, promptTone, promptObjective, includeConstraint, includePerspective, includeStyle, activeTab, user?.email]);

  // Load Automate UI state
  useEffect(() => {
    const loadAutomateUIState = async () => {
      try {
        const key = getUserAutomateUIStateKey(user?.email);
        const stored = await getItem<AutomateUIState>(key);
        if (stored) {
          setAutomationArea(stored.automationArea ?? "");
        }
      } catch (error) {
        console.warn("Failed to load Automate UI state", error);
      }
    };
    if (activeTab === "automation") {
      // Small delay to ensure cacheVersion effect doesn't interfere
      setTimeout(() => {
        loadAutomateUIState().catch(() => undefined);
      }, 100);
    }
  }, [user?.email, activeTab]);

  // Persist Automate UI state (debounced)
  useEffect(() => {
    if (activeTab !== "automation") return;
    const timeoutId = setTimeout(() => {
      const state: AutomateUIState = {
        automationArea
      };
      const key = getUserAutomateUIStateKey(user?.email);
      saveItem(key, state).catch(() => undefined);
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [automationArea, activeTab, user?.email]);

  // Animate arrow bounce when on automation tab and no playbook is selected
  useEffect(() => {
    if (activeTab === "automation" && !commandPlaybook) {
      // Start bouncing animation
      const bounceAnimation = Animated.loop(
        Animated.sequence([
          Animated.timing(arrowBounceAnim, {
            toValue: -8,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(arrowBounceAnim, {
            toValue: 0,
            duration: 600,
            useNativeDriver: true,
          }),
        ])
      );
      bounceAnimation.start();
      return () => {
        bounceAnimation.stop();
        arrowBounceAnim.setValue(0);
      };
    } else {
      // Stop animation when playbook is shown or tab changes
      arrowBounceAnim.setValue(0);
    }
  }, [activeTab, commandPlaybook, arrowBounceAnim]);

  const persistAutomationState = useCallback(
    (overrides?: Partial<AutomationStateSnapshot>) => {
      const snapshot: AutomationStateSnapshot = {
        selectedCommand: overrides?.selectedCommand ?? selectedCommand,
        commandPlaybook: overrides?.commandPlaybook ?? commandPlaybook,
        suggestions: overrides?.suggestions ?? suggestions,
        automationArea: overrides?.automationArea ?? automationArea
      };
      const key = getUserAutomationStateKey(user?.email);
      saveItem(key, snapshot).catch(() => undefined);
    },
    [selectedCommand, commandPlaybook, suggestions, automationArea, user?.email]
  );

  // Helper to detect if text contains Arabic characters
  // Checks the LAST character typed to detect current keyboard language
  const detectInputLanguage = (text: string): "en" | "ar" => {
    if (!text || text.length === 0) return "en";
    
    // Arabic Unicode range: \u0600-\u06FF covers Arabic characters
    const arabicPattern = /[\u0600-\u06FF]/;
    
    // Find the last non-whitespace character - this is what user is CURRENTLY typing
    let lastCharIndex = text.length - 1;
    while (lastCharIndex >= 0 && /\s/.test(text[lastCharIndex])) {
      lastCharIndex--;
    }
    
    // Check the last character typed to detect current keyboard
    if (lastCharIndex >= 0) {
      const lastChar = text[lastCharIndex];
      const isArabic = arabicPattern.test(lastChar);
      return isArabic ? "ar" : "en";
    }
    
    // Fallback: if only whitespace, default to English
    return "en";
  };

  // Update lastUsedLanguage state when messages change
  // CRITICAL: Prioritize USER messages over AI messages to reflect what user is actually typing
  // Only update if user is not currently typing (input is empty)
  useEffect(() => {
    // Don't update language from messages if user is currently typing
    // The handleInputChange will handle language detection while typing
    if (input && input.trim().length > 0) {
      return; // User is typing - don't override their current language
    }
    
    if (aiChatMessages.length > 0) {
      const arabicPattern = /[\u0600-\u06FF\u0750-\u077F]/;
      
      // CRITICAL: Prioritize USER messages - they reflect what language user is actually using
      // Check ONLY the MOST RECENT USER message (not last 3) to respect language switches
      let detectedLang: "en" | "ar" = "en";
      
      // Find the most recent USER message (not AI response)
      const userMessages = aiChatMessages.filter(msg => msg.sender === "user");
      if (userMessages.length > 0) {
        // CRITICAL: Only check the MOST RECENT user message to respect language switches
        // Don't check last 3 messages - that causes it to stick to previous language
        const lastUserMessage = userMessages[userMessages.length - 1];
        if (lastUserMessage && lastUserMessage.content && arabicPattern.test(lastUserMessage.content)) {
        detectedLang = "ar";
      } else {
          // If last message is English, use English (don't check older messages)
          detectedLang = "en";
        }
      } else {
        // No user messages yet, check AI messages as fallback
        const lastMessage = aiChatMessages[aiChatMessages.length - 1];
        if (lastMessage && lastMessage.content && arabicPattern.test(lastMessage.content)) {
            detectedLang = "ar";
        }
      }
      
      setLastUsedLanguage(detectedLang);
      lastUsedLanguageRef.current = detectedLang;
    } else {
      // No messages yet, default to English
      setLastUsedLanguage("en");
      lastUsedLanguageRef.current = "en";
    }
  }, [aiChatMessages, input]);

  // Handle input change with language detection
  const handleInputChange = (text: string) => {
    setInput(text);
    // Immediately detect language from input (even single character)
    const detectedLang = detectInputLanguage(text);
    // ALWAYS update inputLanguage state immediately - this is critical for placeholder updates
    setInputLanguage(detectedLang);
    if (text.trim()) {
      // Update both state and ref when user types - this ensures placeholder updates
      // CRITICAL: This overrides any language detection from messages while user is typing
      setLastUsedLanguage(detectedLang);
      lastUsedLanguageRef.current = detectedLang; // Remember the language being typed
    } else {
      // When input is cleared, reset inputLanguage but keep lastUsedLanguage
      // The useEffect will update lastUsedLanguage based on recent user messages
      // This way placeholder reflects the language of the most recent user message
      setInputLanguage("en");
      // Don't reset lastUsedLanguage here - let useEffect update it from messages
    }
  };

  // Determine placeholder language - calculate directly for immediate updates
  // - When input has content, detect from LAST character typed (current keyboard)
  // - When input is empty, use lastUsedLanguage which reflects recent conversation context
  //   This provides better UX by showing the language the user was likely using
  // Note: React Native doesn't provide keyboard language detection when empty,
  // so we use system RTL setting and conversation context as hints
  const placeholderLanguage: "en" | "ar" = (() => {
    if (input && input.trim().length > 0) {
      // When typing, detect from last character to know current keyboard language
      // This updates IMMEDIATELY as user types
      const detected = detectInputLanguage(input);
      return detected;
    } else {
      // When empty, use lastUsedLanguage which is updated from:
      // 1. System RTL setting (initial hint)
      // 2. Recent messages (via useEffect)
      // 3. Recent typing (via handleInputChange)
      // This way it reflects the conversation context and system settings
      return lastUsedLanguage;
    }
  })();

  const handleSend = async () => {
    if (!input.trim()) {
      return;
    }
    const message = input;
    // Remember the language of the message being sent
    const messageLang = detectInputLanguage(message);
    setLastUsedLanguage(messageLang);
    lastUsedLanguageRef.current = messageLang;
    setInput(""); // Clear input after sending - will be saved to AsyncStorage automatically
    // Don't reset inputLanguage - let it be determined by history for next input
    
    // Mark all partially displayed messages as complete to prevent animation restart
    // When user sends a new message, show previous responses fully (better UX)
    setDisplayedTexts((prev) => {
      const updated: Record<string, string> = {};
      // Process all existing messages
      aiChatMessages.forEach((msg) => {
        if (msg.sender === "assistant" && msg.content) {
          const currentDisplayed = prev[msg.id];
          // If message is fully displayed, keep it
          if (currentDisplayed === msg.content) {
            updated[msg.id] = currentDisplayed;
          } 
          // If message is partially displayed or not started, mark as complete immediately
          else if (currentDisplayed !== undefined) {
            updated[msg.id] = msg.content; // Mark as complete
          }
          // If message hasn't started displaying yet, also mark as complete
          else {
            updated[msg.id] = msg.content; // Mark as complete
          }
        } else {
          // Keep user messages as-is
          if (prev[msg.id] !== undefined) {
            updated[msg.id] = prev[msg.id];
          }
        }
      });
      return updated;
    });
    // Clear typing state - old animations will be stopped by cleanup
    setTypingMessages(new Set());
    setIsTyping(false);
    
    // Enable auto-scroll when sending new message
    shouldAutoScrollRef.current = true;
    
    // Only pass clearHistory if user explicitly cleared cache
    // Otherwise, preserve existing chat history
    await sendChatMessage(message, false);
    
    requestAnimationFrame(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    });
  };

  const startRecording = async () => {
    // Check logout status before accessing native modules
    if (getLoggingOut()) {
      return;
    }
    
    try {
      // Prevent multiple recordings
      try {
        if (isRecording || audioRecorder.isRecording) {
          return;
        }
      } catch (error: any) {
        // Handle native module errors when checking recording status
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException') ||
            error?.message?.includes('Unable to find the native shared object')) {
          if (__DEV__) {
            console.warn('Native module error during recording status check (likely logout cleanup), ignoring...');
          }
          return;
        }
        throw error;
      }
      
      // Check logout status again before proceeding
      if (getLoggingOut()) {
        return;
      }

      // Request permissions first using expo-audio API
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        Alert.alert('Permission Required', 'Please grant microphone permission to record voice messages.');
        return;
      }
      
      // Check logout status before audio mode operations
      if (getLoggingOut()) {
        return;
      }

      // Set audio mode for recording using expo-audio API
      try {
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          shouldPlayInBackground: false,
        });
      } catch (error: any) {
        // Handle native module errors
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException')) {
          if (__DEV__) {
            console.warn('Native module error during audio mode set (likely logout cleanup), ignoring...');
          }
          return;
        }
        throw error;
      }

      // Check logout status before recording operations
      if (getLoggingOut()) {
        return;
      }

      if (__DEV__) {
        console.log('Creating new recording...');
      }
      
      // Prepare and start recording
      try {
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        setIsRecording(true);
      } catch (error: any) {
        // Handle native module errors
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException') ||
            error?.message?.includes('Unable to find the native shared object')) {
          if (__DEV__) {
            console.warn('Native module error during recording start (likely logout cleanup), ignoring...');
          }
          setIsRecording(false);
          return;
        }
        throw error;
      }
    } catch (error: any) {
      // Check if it's a native module error
      if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
          error?.message?.includes('FunctionCallException') ||
          error?.message?.includes('Unable to find the native shared object')) {
        if (__DEV__) {
          console.warn('Native module error during start recording (likely logout cleanup), ignoring...');
        }
        setIsRecording(false);
        return;
      }
      
      if (__DEV__) {
        console.error('Failed to start recording:', error instanceof Error ? error.message : "Unknown error");
      }
      setIsRecording(false);
      
      // Reset audio mode on error
      if (!getLoggingOut()) {
        try {
          await setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: false,
          });
        } catch (e: any) {
          // Handle native module errors
          if (e?.message?.includes('NativeSharedObjectNotFoundException') || 
              e?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn('Native module error during audio mode reset (likely logout cleanup), ignoring...');
            }
          }
        }
      }
      
      const errorMessage = error?.message || String(error);
      if (errorMessage.includes('recorder not prepared') || errorMessage.includes('not ready')) {
        if (!getLoggingOut()) {
          Alert.alert('Recording Error', 'Audio session not ready. Please try again.');
        }
      } else {
        if (!getLoggingOut()) {
          Alert.alert('Error', `Failed to start recording: ${errorMessage}. Please try again.`);
        }
      }
    }
  };

  const cancelRecording = async () => {
    // Check logout status before accessing native modules
    if (getLoggingOut()) {
      setIsRecording(false);
      return;
    }
    
    try {
      if (!isRecording && !audioRecorder.isRecording) {
        return;
      }
    } catch (error: any) {
      // Handle native module errors when checking recording status
      if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
          error?.message?.includes('FunctionCallException') ||
          error?.message?.includes('Unable to find the native shared object')) {
        if (__DEV__) {
          console.warn('Native module error during recording status check (likely logout cleanup), ignoring...');
        }
        setIsRecording(false);
        return;
      }
      throw error;
    }
    
    // Check logout status again before proceeding
    if (getLoggingOut()) {
      setIsRecording(false);
      return;
    }
    
    try {
      // Stop recording if it's active
      if (getLoggingOut()) {
        setIsRecording(false);
        return;
      }
      
      try {
        if (audioRecorder.isRecording) {
          await audioRecorder.stop();
        }
      } catch (error: any) {
        // Handle native module errors
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException') ||
            error?.message?.includes('Unable to find the native shared object')) {
          if (__DEV__) {
            console.warn('Native module error during audio recorder stop (likely logout cleanup), ignoring...');
          }
          setIsRecording(false);
          return;
        }
        throw error;
      }
      
      setIsRecording(false);
      
      // Check logout status before audio mode operations
      if (getLoggingOut()) {
        return;
      }
      
      // Keep audio mode active to prevent session deactivation
      // This prevents "recorder not prepared" errors on next recording
      try {
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
      } catch (error: any) {
        // Handle native module errors
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException')) {
          if (__DEV__) {
            console.warn('Native module error during audio mode set (likely logout cleanup), ignoring...');
          }
          return;
        }
        throw error;
      }
      
      if (__DEV__) {
        console.log('Recording cancelled by user');
      }
    } catch (error: any) {
      // Check if it's a native module error
      if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
          error?.message?.includes('FunctionCallException') ||
          error?.message?.includes('Unable to find the native shared object')) {
        if (__DEV__) {
          console.warn('Native module error during cancel recording (likely logout cleanup), ignoring...');
        }
        setIsRecording(false);
        return;
      }
      
      console.error('Failed to cancel recording', error);
      
      // Try to stop if still recording
      if (!getLoggingOut()) {
        try {
          if (audioRecorder.isRecording) {
            await audioRecorder.stop();
          }
        } catch (e: any) {
          // Handle native module errors
          if (e?.message?.includes('NativeSharedObjectNotFoundException') || 
              e?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn('Native module error during cleanup stop (likely logout cleanup), ignoring...');
            }
          }
        }
      }
      
      setIsRecording(false);
      
      // Keep audio mode active even on error
      if (!getLoggingOut()) {
        try {
          await setAudioModeAsync({
            allowsRecording: true,
            playsInSilentMode: true,
          });
        } catch (e: any) {
          // Handle native module errors
          if (e?.message?.includes('NativeSharedObjectNotFoundException') || 
              e?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn('Native module error during audio mode set (likely logout cleanup), ignoring...');
            }
          }
        }
      }
    }
  };

  const stopRecording = async () => {
    // Check logout status before accessing native modules
    if (getLoggingOut()) {
      setIsRecording(false);
      return;
    }
    
    try {
      if (!isRecording && !audioRecorder.isRecording) {
        return;
      }
    } catch (error: any) {
      // Handle native module errors when checking recording status
      if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
          error?.message?.includes('FunctionCallException') ||
          error?.message?.includes('Unable to find the native shared object')) {
        if (__DEV__) {
          console.warn('Native module error during recording status check (likely logout cleanup), ignoring...');
        }
        setIsRecording(false);
        return;
      }
      throw error;
    }

    try {
      setIsRecording(false);
      
      // Check logout status before stopping
      if (getLoggingOut()) {
        return;
      }
      
      // Stop recording
      try {
        await audioRecorder.stop();
      } catch (error: any) {
        // Handle native module errors
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException') ||
            error?.message?.includes('Unable to find the native shared object')) {
          if (__DEV__) {
            console.warn('Native module error during audio recorder stop (likely logout cleanup), ignoring...');
          }
          return;
        }
        throw error;
      }
      
      // Check logout status before accessing URI
      if (getLoggingOut()) {
        return;
      }
      
      // Get URI from recorder
      const uri = audioRecorder.uri;
      
      // Reset audio mode
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: false,
        });
      } catch (error: any) {
        // Handle native module errors
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException')) {
          if (__DEV__) {
            console.warn('Native module error during audio mode reset (likely logout cleanup), ignoring...');
          }
        }
      }

      // Send voice message if we have a URI
      if (uri && !getLoggingOut()) {
        await sendVoiceMessage(uri);
      } else {
        if (__DEV__) {
          console.warn('Recording stopped but no URI available');
        }
        if (!getLoggingOut()) {
          Alert.alert('Error', 'Failed to get recording file. Please try again.');
        }
      }
    } catch (error: any) {
      // Check if it's a native module error
      if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
          error?.message?.includes('FunctionCallException') ||
          error?.message?.includes('Unable to find the native shared object')) {
        if (__DEV__) {
          console.warn('Native module error during stop recording (likely logout cleanup), ignoring...');
        }
        setIsRecording(false);
        return;
      }
      
      console.error('Failed to stop recording', error);
      
      // Clean up on error
      if (!getLoggingOut()) {
        try {
          if (audioRecorder.isRecording) {
            await audioRecorder.stop();
          }
        } catch (e: any) {
          // Handle native module errors
          if (e?.message?.includes('NativeSharedObjectNotFoundException') || 
              e?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn('Native module error during cleanup stop (likely logout cleanup), ignoring...');
            }
          }
        }
      }
      
      // Reset audio mode on error
      if (!getLoggingOut()) {
        try {
          await setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: false,
          });
        } catch (e: any) {
          // Handle native module errors
          if (e?.message?.includes('NativeSharedObjectNotFoundException') || 
              e?.message?.includes('FunctionCallException')) {
            if (__DEV__) {
              console.warn('Native module error during audio mode reset (likely logout cleanup), ignoring...');
            }
          }
        }
      }
      
      setIsRecording(false);
      
      if (!getLoggingOut()) {
        Alert.alert('Error', 'Failed to stop recording. Please try again.');
      }
    }
  };

  const playAudio = async (audioUri: string, messageId: string) => {
    try {
      // Stop current player if exists
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      if (playingAudioId === messageId) {
        setPlayingAudioId(null);
        return;
      }

      setPlayingAudioId(messageId);
      
      // Use expo-av for playback (simpler and more reliable)
      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUri },
        { shouldPlay: true }
      );
      soundRef.current = sound;

      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlayingAudioId(null);
          sound.unloadAsync().catch(() => {}); // Ignore cleanup errors
          soundRef.current = null;
        }
      });
    } catch (error) {
      console.error('Failed to play audio', error);
      Alert.alert('Error', 'Failed to play audio. Please try again.');
      setPlayingAudioId(null);
    }
  };

  useEffect(() => {
    return () => {
      // CRITICAL: Don't access native modules if logout is in progress
      if (getLoggingOut()) {
        return;
      }
      
      // Cleanup: stop recording if active
      try {
        // Check if audioRecorder is still valid before accessing properties
        if (audioRecorder && audioRecorder.isRecording) {
          audioRecorder.stop().catch((error: any) => {
            // Handle native module errors gracefully
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('FunctionCallException') ||
                error?.message?.includes('Unable to find the native shared object')) {
              // Native module was cleaned up, ignore the error
              if (__DEV__) {
                console.warn('Native module error during audio recorder cleanup (likely logout cleanup), ignoring...');
              }
            }
            // Ignore other cleanup errors
          });
        }
      } catch (error: any) {
        // Handle errors when checking isRecording property
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException') ||
            error?.message?.includes('Unable to find the native shared object')) {
          if (__DEV__) {
            console.warn('Native module error during audio recorder check (likely logout cleanup), ignoring...');
          }
        }
        // Ignore other errors during cleanup
      }
      
      // Cleanup audio player if exists
      try {
        if (soundRef.current) {
          soundRef.current.unloadAsync().catch((error: any) => {
            // Handle native module errors gracefully
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('FunctionCallException') ||
                error?.message?.includes('Unable to find the native shared object')) {
              // Native module was cleaned up, ignore the error
              if (__DEV__) {
                console.warn('Native module error during audio player cleanup (likely logout cleanup), ignoring...');
              }
            }
            // Ignore other cleanup errors
          });
        }
      } catch (error: any) {
        // Handle errors when accessing soundRef
        if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
            error?.message?.includes('FunctionCallException') ||
            error?.message?.includes('Unable to find the native shared object')) {
          if (__DEV__) {
            console.warn('Native module error during audio player check (likely logout cleanup), ignoring...');
          }
        }
        // Ignore other errors during cleanup
      }
    };
  }, [audioRecorder]);

  useEffect(() => {
    if (route.params?.tab) {
      setActiveTab(route.params.tab);
    }
    // Handle preset mode for content tab
    if (route.params?.tab === "content" && route.params?.preset?.mode) {
      setContentType(route.params.preset.mode as CreatorMode);
    }
  }, [route.params?.tab, route.params?.focusId, route.params?.preset]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    if (
      (contentType === "blog" || contentType === "social") &&
      creatorTypeRef.current !== contentType
    ) {
      setTone("");
      setTopic("");
    }
    // Clear tone and topic when switching TO image section
    if (contentType === "image" && creatorTypeRef.current !== "image") {
      setTone("");
      setTopic("");
      // Restore latest images from history when switching to image mode
      const latestImageEntry = creatorHistory.find((entry) => entry.type === "image");
      if (latestImageEntry && Array.isArray(latestImageEntry.content)) {
        const imageUris = latestImageEntry.content as string[];
        if (imageUris.length > 0) {
          // Restore images immediately
          setImageOutputs(imageUris);
          
          // Load persisted state to get imageLocalUris mappings
          const loadAndRestoreImages = async () => {
            try {
              const key = getUserCreatorContentStateKey(user?.email);
              const stored = await getItem<CreatorContentState>(key);
              
              // Check existing imageLocalUris from persisted state
              const storedLocalUris = stored?.imageLocalUris || {};
              
          // Verify cached files exist and mark as loaded
          await Promise.all(
            imageUris.map(async (uri) => {
              try {
                // First check if we have a stored local URI mapping
                const existingLocalUri = storedLocalUris[uri];
                if (existingLocalUri) {
                  const fileInfo = await FileSystem.getInfoAsync(existingLocalUri);
                  if (fileInfo.exists) {
                    // Image is cached and exists, mark as loaded immediately
                    setImageLoadStates((prev) => ({ ...prev, [uri]: true }));
                    setImageLocalUris((prev) => ({ ...prev, [uri]: existingLocalUri }));
                    return; // Already cached, no need to re-cache
                  }
                }
                
                // If no existing mapping or file doesn't exist, prime cache in background
                primeImageCache([uri]).catch(() => undefined);
              } catch (error) {
                // Prime cache in background if check fails
                primeImageCache([uri]).catch(() => undefined);
              }
            })
          );
            } catch (error) {
              // If loading fails, just prime cache for all images
              primeImageCache(imageUris).catch(() => undefined);
            }
          };
          
          loadAndRestoreImages().catch(() => undefined);
        }
      }
    }
    creatorTypeRef.current = contentType;
  }, [contentType, creatorHistory, primeImageCache]);

  // Track initial voice messages loaded from storage (to prevent auto-play on app restart)
  useEffect(() => {
    if (activeTab === 'chat' && hasFetchedInitialRef.current && initialVoiceMessageIdsRef.current.size === 0) {
      // Mark all existing voice messages as "already loaded" so they don't auto-play
      const voiceMessages = aiChatMessages.filter(msg => msg.sender === 'assistant' && msg.audioUri);
      voiceMessages.forEach((msg) => {
        initialVoiceMessageIdsRef.current.add(msg.id);
      });
      // Mark the latest one as played to prevent auto-play
      if (voiceMessages.length > 0) {
        const latest = voiceMessages.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
        lastPlayedAudioIdRef.current = latest.id;
      }
    }
  }, [aiChatMessages, activeTab]);

  // Auto-play voice responses when received (only for NEW messages, not loaded from storage)
  useEffect(() => {
    if (activeTab !== 'chat') return;
    if (playingAudioId) return; // Don't interrupt if already playing
    if (!hasFetchedInitialRef.current) return; // Don't play until initial load is complete
    if (soundRef.current) return; // Don't play if audio is already loaded/playing
    
    // Find the latest assistant message with audioUri that hasn't been played
    const latestVoiceMessage = aiChatMessages
      .filter(msg => 
        msg.sender === 'assistant' && 
        msg.audioUri && 
        msg.content && 
        msg.content.trim().length > 0 && // Only play if there's actual content
        !msg.id.includes('-temp') && // Don't play temporary messages
        !initialVoiceMessageIdsRef.current.has(msg.id) && // Don't play messages loaded from storage
        msg.id !== lastPlayedAudioIdRef.current // Don't play if already played
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
    
    if (latestVoiceMessage && latestVoiceMessage.audioUri) {
      const messageId = latestVoiceMessage.id;
      const audioUri = latestVoiceMessage.audioUri;
      
      // Mark as played immediately to prevent duplicate triggers
      lastPlayedAudioIdRef.current = messageId;
      initialVoiceMessageIdsRef.current.add(messageId);
      
      // Small delay to ensure audio file is saved and UI is ready
      setTimeout(async () => {
        // Double-check we're not already playing something
        if (playingAudioId || soundRef.current) {
          return;
        }
        
        try {
          // Verify file exists before playing - retry if not ready yet
          let fileInfo = await FileSystem.getInfoAsync(audioUri);
          let retries = 0;
          while (!fileInfo.exists && retries < 5) {
            await new Promise(resolve => setTimeout(resolve, 200));
            fileInfo = await FileSystem.getInfoAsync(audioUri);
            retries++;
          }
          
          if (fileInfo.exists && audioUri) {
            await playAudio(audioUri, messageId);
          } else if (__DEV__) {
            console.warn('Audio file not found after retries:', audioUri);
          }
        } catch (error) {
          if (__DEV__) {
            console.error('Error auto-playing audio:', error);
          }
        }
      }, 300); // Reduced delay to 300ms for faster auto-play
    }
  }, [aiChatMessages, activeTab, playingAudioId]);

  // CRITICAL: Auto-load messages when chat tab is active
  // NEVER fetch greeting message if messages exist in storage
  // Only show greeting if storage is completely empty (first time user)
  useEffect(() => {
    // Early return if logout is in progress or no user
    if (getLoggingOut() || !user?.email) {
      return;
    }
    
    if (activeTab === "chat" && !hasFetchedInitialRef.current) {
        hasFetchedInitialRef.current = true;
        
      // ALWAYS check storage first - don't rely on state
      // This ensures we never wipe out existing chat history
      const checkAndLoad = async () => {
        // Check logout status before any operations
        if (getLoggingOut() || !user?.email) {
          hasFetchedInitialRef.current = false;
          return;
        }
        
        try {
          // Get user-specific chat storage key
          const userChatKey = getUserChatStorageKey(user?.email);
          
          // Check logout status again before accessing storage
          if (getLoggingOut() || !user?.email) {
            hasFetchedInitialRef.current = false;
            return;
          }
          
          // Check storage directly - this is the source of truth
          let storedMessages: AIChatMessage[] | null = null;
          try {
            storedMessages = await getItem<AIChatMessage[]>(userChatKey);
          } catch (error: any) {
            // Handle native module errors gracefully
            if (error?.message?.includes('NativeSharedObjectNotFoundException') || 
                error?.message?.includes('FunctionCallException') ||
                error?.message?.includes('Calling the \'get\' function has failed')) {
              if (__DEV__) {
                console.warn("Native module error during getItem (likely logout cleanup), aborting...");
              }
              hasFetchedInitialRef.current = false;
              return;
            }
            throw error;
          }
          
          // Check logout status again after storage access
          if (getLoggingOut() || !user?.email) {
            hasFetchedInitialRef.current = false;
            return;
          }
          
          if (storedMessages && storedMessages.length > 0) {
            // Messages exist in storage - load them using fetchChatMessages(false)
            // This will check storage and load without clearing
            await fetchChatMessages(false);
            
            // Immediately mark all loaded messages as fully displayed to skip animation
            const fullyDisplayed: Record<string, string> = {};
            storedMessages.forEach((msg) => {
              if (msg.content) {
                fullyDisplayed[msg.id] = msg.content;
              }
            });
            setDisplayedTexts((prev) => ({ ...prev, ...fullyDisplayed }));
        setTypingMessages(new Set());
        setIsTyping(false);
        
            return;
          }
          
          // ONLY if storage is completely empty, fetch welcome message (first time user)
          setTypingMessages(new Set());
          setIsTyping(false);
          
          // Fetch with reset=true ONLY if storage is empty (first time)
          await fetchChatMessages(true);
        } catch (error) {
          // Check if it's a logout-related error
          if (getLoggingOut() || !user?.email) {
            hasFetchedInitialRef.current = false;
            return;
          }
          
          console.error("Failed to check/load chat messages", error);
          // If storage check fails, only fetch welcome if we're sure there are no messages
          // Don't risk wiping out existing chat
          try {
            // Check logout status before fallback check
            if (getLoggingOut() || !user?.email) {
              hasFetchedInitialRef.current = false;
              return;
            }
            
            const userChatKey = getUserChatStorageKey(user?.email);
            const fallbackCheck = await getItem<AIChatMessage[]>(userChatKey);
            
            // Check logout status again
            if (getLoggingOut() || !user?.email) {
              hasFetchedInitialRef.current = false;
              return;
            }
            
            if (!fallbackCheck || fallbackCheck.length === 0) {
              setTypingMessages(new Set());
              setIsTyping(false);
              try {
                await fetchChatMessages(true);
              } catch (fetchError) {
                console.error("Failed to fetch chat messages", fetchError);
                hasFetchedInitialRef.current = false;
              }
            }
          } catch (fallbackError: any) {
            // Handle native module errors in fallback
            if (fallbackError?.message?.includes('NativeSharedObjectNotFoundException') || 
                fallbackError?.message?.includes('FunctionCallException')) {
              if (__DEV__) {
                console.warn("Native module error during fallback check (likely logout cleanup), aborting...");
              }
              hasFetchedInitialRef.current = false;
              return;
            }
            hasFetchedInitialRef.current = false;
          }
        }
      };
      
      checkAndLoad();
    }
  }, [activeTab, fetchChatMessages, user?.email]);

  // Mark all existing messages as fully displayed when first loaded from storage
  // This prevents animation from playing for old messages
  // EXCEPTION: Greeting message should always animate on first display
  // Use a ref to track which message IDs were present at initial load
  const initialMessageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    // Only mark messages as fully displayed on the FIRST load (when messages come from storage)
    // After that, new messages should animate normally
    if (aiChatMessages.length > 0 && hasFetchedInitialRef.current && initialMessageIdsRef.current.size === 0) {
      // First time loading - mark all existing messages as fully displayed
      // EXCEPT: Don't mark greeting message if it hasn't been shown before (let it animate)
      const fullyDisplayed: Record<string, string> = {};
      const initialIds = new Set<string>();
      aiChatMessages.forEach((message) => {
        if (message.content) {
          // Skip marking greeting message as fully displayed if it hasn't been shown before
          // This allows it to animate on first display
          const isGreeting = message.content === GREETING_MESSAGE;
          if (isGreeting && !greetingShownRef.current) {
            // Don't mark greeting as fully displayed - let it animate
            initialIds.add(message.id);
            return;
          }
          fullyDisplayed[message.id] = message.content;
          initialIds.add(message.id);
    }
      });
      setDisplayedTexts((prev) => ({ ...prev, ...fullyDisplayed }));
      setTypingMessages(new Set());
      setIsTyping(false);
      initialMessageIdsRef.current = initialIds;
    }
  }, [aiChatMessages.length, hasFetchedInitialRef.current]); // Only run when message count changes or fetch completes

  // Handle typing animation for assistant messages
  useEffect(() => {
    const cleanupFunctions: (() => void)[] = [];
    
    // FIX 2: Clean up typing state for messages that no longer exist (removed temp messages)
    setTypingMessages((prevTyping) => {
      const messageIds = new Set(aiChatMessages.map(msg => msg.id));
      const cleaned = new Set<string>();
      prevTyping.forEach(msgId => {
        if (messageIds.has(msgId)) {
          cleaned.add(msgId);
        }
      });
      if (cleaned.size === 0 && prevTyping.size > 0) {
        setIsTyping(false);
      }
      return cleaned;
    });
    
    // Process each assistant message
    aiChatMessages.forEach((message) => {
      if (message.sender !== "assistant") {
        return;
      }
      
      // Handle temporary typing indicator (empty content message)
      if (!message.content || message.content === "") {
        // This is a typing indicator message - show typing dots
        setTypingMessages((prevTyping) => {
          if (!prevTyping.has(message.id)) {
            setIsTyping(true);
            return new Set(prevTyping).add(message.id);
          }
          return prevTyping;
        });
        setDisplayedTexts((prev) => {
          if (prev[message.id] === undefined) {
            return { ...prev, [message.id]: "" };
          }
          return prev;
        });
        return; // Don't animate empty messages
      }
      
      // Check if this message needs animation
      setDisplayedTexts((prev) => {
        const currentDisplayed = prev[message.id];
        const isFullyDisplayed = currentDisplayed === message.content;
        const isGreetingMessage = message.content === GREETING_MESSAGE;
        
        // If already fully displayed, ensure it's marked complete
        if (isFullyDisplayed) {
          // Mark greeting as shown if this is the greeting message
          if (isGreetingMessage) {
            greetingShownRef.current = true;
          }
          // Remove from typing messages if it's there
          setTypingMessages((prevTyping) => {
            if (prevTyping.has(message.id)) {
              const next = new Set(prevTyping);
              next.delete(message.id);
              if (next.size === 0) {
                setIsTyping(false);
              }
              return next;
            }
            return prevTyping;
          });
          return prev;
        }
        
        // If already animating (has entry but not complete), skip - let it continue
        if (currentDisplayed !== undefined && currentDisplayed !== "" && currentDisplayed !== message.content) {
          return prev;
        }
        
        // For greeting message: if it's already been displayed once, skip animation and show immediately
        if (isGreetingMessage && currentDisplayed === undefined) {
          // Check if greeting has been shown before using ref (more reliable than checking Object.values)
          if (greetingShownRef.current) {
            // Greeting was already shown, display immediately without animation
            return { ...prev, [message.id]: GREETING_MESSAGE };
          }
        }
        
        // CRITICAL: If message is already in displayedTexts with full content, skip animation
        // This happens when messages are loaded from storage
        if (currentDisplayed === message.content) {
          return prev;
        }
        
        // Start animation only if not displayed yet (undefined) or empty string
        if (currentDisplayed === undefined || currentDisplayed === "") {
          const messageId = message.id;
          const fullText = message.content;
          
          // Check if already animating to prevent duplicate animations
          setTypingMessages((prevTyping) => {
            if (prevTyping.has(messageId)) {
              return prevTyping; // Already animating
            }
            setIsTyping(true);
            return new Set(prevTyping).add(messageId);
          });
          
          // Initialize with empty string if not already set
          const updated = currentDisplayed === undefined 
            ? { ...prev, [messageId]: "" }
            : prev;
          
          // FIX 1: Calculate adaptive typing speed based on API response time
          // If API response time is available, match animation speed to it
          // Otherwise use default speed
          let typingDelay = 30; // Default: 30ms per character
          let startDelay = 100; // Default: 100ms initial delay
          
          if (message.apiResponseTime && message.apiResponseTime > 0 && fullText.length > 0) {
            // Calculate delay per character to match API response time
            // Add small buffer (20%) to make animation slightly faster than API for better UX
            const targetAnimationTime = message.apiResponseTime * 0.8;
            const calculatedDelay = Math.max(5, Math.min(50, targetAnimationTime / fullText.length));
            typingDelay = calculatedDelay;
            startDelay = 50; // Shorter initial delay when we have API timing
          }
          
          // Start typing animation after short delay
          let currentIndex = 0;
          let typingInterval: NodeJS.Timeout | null = null;
          const delayTimeout = setTimeout(() => {
            typingInterval = setInterval(() => {
              currentIndex += 1;
              const displayedText = fullText.substring(0, currentIndex);
              
              setDisplayedTexts((prevDisplayed) => ({
                ...prevDisplayed,
                [messageId]: displayedText
              }));
              
              if (currentIndex >= fullText.length) {
                if (typingInterval) {
                  clearInterval(typingInterval);
                  typingInterval = null;
                }
                // Mark greeting as shown if this is the greeting message
                if (fullText === GREETING_MESSAGE) {
                  greetingShownRef.current = true;
                }
                // Ensure final text is set
                setDisplayedTexts((prevDisplayed) => ({
                  ...prevDisplayed,
                  [messageId]: fullText
                }));
                // Remove from typing messages
                setTypingMessages((prevTyping) => {
                  const next = new Set(prevTyping);
                  next.delete(messageId);
                  if (next.size === 0) {
                    setIsTyping(false);
                  }
                  return next;
                });
              }
            }, typingDelay);
          }, startDelay);
          
          // Store cleanup for both timeout and interval
          // This ensures both are cleared when component unmounts or messages change
          cleanupFunctions.push(() => {
            clearTimeout(delayTimeout);
            if (typingInterval) {
              clearInterval(typingInterval);
              typingInterval = null;
            }
          });
          
          return updated;
        }
        
        return prev;
      });
    });
    
    return () => {
      cleanupFunctions.forEach((cleanup) => cleanup());
    };
  }, [aiChatMessages]);

  // Track previous cacheVersion to only clear when it actually changes (not on mount)
  const prevCacheVersionRef = useRef<number | null>(null);
  
  // Clear state when cacheVersion changes (triggered by clearCache)
  // Only clear when cacheVersion actually increments (cache was cleared), not on initial mount
  useEffect(() => {
    // Skip on initial mount (prevCacheVersionRef.current is null)
    if (prevCacheVersionRef.current === null) {
      prevCacheVersionRef.current = cacheVersion;
      return;
    }
    
    // Only clear if cacheVersion actually increased (cache was cleared)
    if (cacheVersion <= prevCacheVersionRef.current) {
      return;
    }
    
    prevCacheVersionRef.current = cacheVersion;
    
    // Clear all creator content state
    setTextOutputs({ blog: "", social: "", prompt: "" });
    setImageOutputs([]);
    setImageLoadStates({});
    setImageLocalUris({});
    setUploadedImageUri(null); // Clear uploaded image
    cleanupCachedImages().catch(() => undefined);
    // Clear creator history state
    setCreatorHistory([]);
    // Clear automation state
    setSelectedCommand(null);
    setCommandPlaybook(null);
    setSuggestions([]);
    setAutomationArea("");
    // Clear prompt generator state
    setPromptType("");
    setPromptTone("");
    setPromptObjective("");
    setIncludeConstraint(true);
    setIncludePerspective(true);
    setIncludeStyle(true);
    setPromptResult(null);
    // Clear typing animation state
    setTypingMessages(new Set());
    setDisplayedTexts({});
    setIsTyping(false);
    // Reset greeting shown flag
    greetingShownRef.current = false;
    initialMessageIdsRef.current = new Set();
    // Reset fetch flag so messages are fetched again when chat tab opens
    hasFetchedInitialRef.current = false;

    // Save cleared state to AsyncStorage (storage is already cleared by clearCache, but ensure consistency)
    (async () => {
      const creatorKey = getUserCreatorHistoryKey(user?.email);
      await saveItem(creatorKey, []);
      const automationKey = getUserAutomationStateKey(user?.email);
      await saveItem(automationKey, {
        selectedCommand: null,
        commandPlaybook: null,
        suggestions: [],
        automationArea: ""
      });
      // Also clear UI state storage keys
      const aiChatUIKey = getUserAIChatUIStateKey(user?.email);
      const creatorUIKey = getUserCreatorUIStateKey(user?.email);
      const automateUIKey = getUserAutomateUIStateKey(user?.email);
      const creatorContentKey = getUserCreatorContentStateKey(user?.email);
      await Promise.all([
        saveItem(aiChatUIKey, null),
        saveItem(creatorUIKey, null),
        saveItem(automateUIKey, null),
        saveItem(creatorContentKey, null)
      ]);
      // Clear input state variables
      setInput("");
      setTone("");
      setTopic("");
      setContentType("blog");
    })().catch(() => undefined);
    
    // If chat tab is already active, fetch messages immediately with reset
    if (activeTabRef.current === "chat") {
      hasFetchedInitialRef.current = true;
      setTypingMessages(new Set());
      setIsTyping(false);
      // Fetch with reset - this will get welcome message from server
      fetchChatMessages(true)
        .catch((error) => {
          console.error("Failed to fetch chat messages after cache clear", error);
          hasFetchedInitialRef.current = false;
        });
    }
  }, [cacheVersion, fetchChatMessages, cleanupCachedImages, user?.email]);

  // Track keyboard height for Android to adjust offset when keyboard appears
  useEffect(() => {
    if (Platform.OS !== "android") return;

    const keyboardDidShow = Keyboard.addListener("keyboardDidShow", (e) => {
      // Use the actual keyboard height to adjust offset
      setKeyboardHeight(e.endCoordinates.height);
    });

    const keyboardDidHide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardHeight(0);
    });

    return () => {
      keyboardDidShow.remove();
      keyboardDidHide.remove();
    };
  }, []);

  const handleImageUpload = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission needed", "Allow photo access to upload an image.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, // Security: Only allow images
      allowsEditing: true,
      quality: 0.9
    });
    if (!result.canceled && result.assets?.length) {
      const asset = result.assets[0];
      const imageUri = asset.uri;
      const imageName = asset.fileName || imageUri.split('/').pop() || 'image.jpg';
      
      // Security: Validate image type
      if (!validateImageType(imageName)) {
        Alert.alert(
          "Invalid Image Type",
          `Only the following image types are allowed: ${ALLOWED_IMAGE_EXTENSIONS.join(', ')}`,
          [{ text: "OK" }]
        );
        return;
      }
      
      // Security: Check image size before setting it
      try {
        const fileInfo = await FileSystem.getInfoAsync(imageUri);
        if (fileInfo.exists && fileInfo.size !== undefined) {
          if (fileInfo.size > MAX_IMAGE_UPLOAD_SIZE) {
            const maxSizeMB = MAX_IMAGE_UPLOAD_SIZE / (1024 * 1024);
            Alert.alert(
              "Image Too Large",
              `Please use an image smaller than ${maxSizeMB}MB.\n\nYour image size: ${formatFileSize(fileInfo.size)}`,
              [{ text: "OK" }]
            );
            return;
          }
        }
      } catch (sizeError) {
        // If size check fails, still proceed (file might be valid)
        if (__DEV__) {
          console.warn("Failed to check image size:", sizeError);
        }
      }
      
      setUploadedImageUri(imageUri);
    }
  };

  const handleRemoveUploadedImage = () => {
    setUploadedImageUri(null);
  };

  const handleGenerateContent = async () => {
    if (contentType === "image") {
      // For image-to-image: only topic is required (what changes to make)
      // For text-to-image: both tone and topic are required
      if (uploadedImageUri) {
        // Image-to-image mode: only topic is required
        if (!topic.trim()) {
          Alert.alert("Visuals Creator", "Describe what changes you want to make to the uploaded image.");
          return;
        }
      } else {
        // Text-to-image mode: both tone and topic are required
      const hasTone = tone.trim().length > 0;
      const hasTopic = topic.trim().length > 0;
      if (!hasTone && !hasTopic) {
        Alert.alert("Visuals Creator", "Add an art direction or style before creating visuals.");
        return;
      }
      if (!hasTone) {
        Alert.alert("Visuals Creator", "Add an art direction or style before creating visuals.");
        return;
      }
      if (!hasTopic) {
        Alert.alert("Visuals Creator", "Add a topic or idea before creating visuals.");
        return;
        }
      }
    } else if (contentType === "prompt") {
      if (!promptObjective.trim()) {
        Alert.alert("Prompt", "Add a subject so we know what to generate.");
        return;
      }
    } else {
      if (!tone.trim()) {
        Alert.alert("Content Creator", "Add a tone or vibe before creating content.");
        return;
      }
      if (!topic.trim()) {
        Alert.alert("Content Creator", "Add a topic or idea before creating content.");
        return;
      }
    }

    // Security: Final validation for image-to-image upload before generation
    if (contentType === "image" && uploadedImageUri) {
      try {
        const fileInfo = await FileSystem.getInfoAsync(uploadedImageUri);
        if (fileInfo.exists && fileInfo.size !== undefined) {
          if (fileInfo.size > MAX_IMAGE_UPLOAD_SIZE) {
            const maxSizeMB = MAX_IMAGE_UPLOAD_SIZE / (1024 * 1024);
            Alert.alert(
              "Image Too Large",
              `Please use an image smaller than ${maxSizeMB}MB.\n\nYour image size: ${formatFileSize(fileInfo.size)}`,
              [{ text: "OK" }]
            );
            return;
          }
        }
      } catch (sizeError) {
        // If size check fails, still proceed (file might be valid)
        if (__DEV__) {
          console.warn("Failed to check image size before generation:", sizeError);
        }
      }
    }
    
    setIsProcessing(true);
    try {
    if (contentType === "image") {
      // Don't clear existing images - preserve them for display
      // Only clear if user explicitly wants to start fresh (we'll keep current behavior of showing new images)
      // But preserve imageLocalUris and imageLoadStates for instant display
      const images = await generateImages({ 
        prompt: topic, 
        style: uploadedImageUri ? '' : (tone || ''), // Empty string for image-to-image, tone for text-to-image
        imageUri: uploadedImageUri || undefined
      });
      
      if (__DEV__) {
        console.log('Generated images response:', images, 'Type:', typeof images, 'Is Array:', Array.isArray(images));
      }
      
      // Ensure images is an array
      let imageArray: string[] = [];
      if (Array.isArray(images)) {
        imageArray = images;
      } else if (images && typeof images === 'string') {
        imageArray = [images];
      } else if (images && typeof images === 'object' && 'imageUrl' in images) {
        imageArray = [(images as any).imageUrl];
      }
      
      // Filter out invalid URLs and ensure they're valid strings
      // Accept both HTTP/HTTPS URLs and base64 data URLs (for Replicate image-to-image)
      const nextImages = imageArray.filter((uri): uri is string => {
        if (typeof uri !== 'string' || uri.trim() === '') {
          if (__DEV__) {
            console.warn('Filtered out non-string or empty URI:', uri, typeof uri);
          }
          return false;
        }
        const isValid = uri.startsWith('http://') || 
                       uri.startsWith('https://') || 
                       uri.startsWith('data:image/');
        if (!isValid && __DEV__) {
          console.warn('Filtered out invalid image URI (not http/https/data:):', uri.substring(0, 100));
        }
        return isValid;
      });
      
      if (__DEV__) {
        console.log('Final filtered images:', nextImages, 'Count:', nextImages.length);
      }
      // Set new images (these will replace the current display, but history is preserved)
      setImageOutputs(nextImages);
      // Preserve existing imageLoadStates for history images, only set new ones to false
      setImageLoadStates((prev) => {
        const next = { ...prev }; // Preserve existing states
        nextImages.forEach((uri) => {
          // Only set to false if not already set (preserve existing true states)
          if (!(uri in next)) {
            next[uri] = false;
          }
        });
        return next;
      });
      
      // Prime cache for new images (preserves existing cached images)
      // This will download and cache images, and update imageLocalUris
      if (nextImages.length > 0) {
        // Start caching immediately (don't await - let it run in background)
        primeImageCache(nextImages).catch(() => undefined);
        
        // Save images to Creator History and Recent Activity
        persistCreatorHistoryEntry({
          id: uuid(),
          type: "image",
          tone: uploadedImageUri ? "Image-to-Image" : tone,
          topic,
          content: nextImages,
          timestamp: new Date().toISOString()
        });
        
        // Persist immediately to ensure images are saved even if user leaves quickly
        await persistCreatorContentState();
        const toolHistoryEntry = {
          id: `image-${Date.now()}`,
          tool: "Visuals Creator",
          input: {
            topic,
            mode: uploadedImageUri ? "image-to-image" : "text-to-image"
          },
          output: { images: nextImages.length },
          summary: `Generated ${nextImages.length} image${nextImages.length === 1 ? "" : "s"} for "${(topic || "untitled").slice(0, 40)}${(topic || "").length > 40 ? "..." : ""}"`,
        timestamp: new Date().toISOString(),
        source: "ai-studio",
        hiddenFromTools: true
        } as const;
        await appendToolHistory(toolHistoryEntry as any);
      } else if (images && images.length > 0) {
        // If we got images but they were filtered out, log it
        if (__DEV__) {
          console.warn('Images were filtered out - invalid URLs:', images);
        }
      }
    } else if (contentType === "prompt") {
      const selectedType =
        (promptType as PromptTypeOption) ||
        PROMPT_TYPE_OPTIONS[Math.floor(Math.random() * PROMPT_TYPE_OPTIONS.length)];
      const selectedTone =
        (promptTone as ToneOption) ||
        TONE_OPTIONS[Math.floor(Math.random() * TONE_OPTIONS.length)];

      const safeSubject = (promptObjective || topic || "Untitled concept").trim();
      const contextParts: string[] = [];
      contextParts.push(`Tone: ${selectedTone}`);
      contextParts.push(`Type: ${selectedType}`);
      if (includeConstraint) contextParts.push("Include constraints");
      if (includePerspective) contextParts.push("Include narrative perspective");
      if (includeStyle) contextParts.push("Match requested pacing/style toggles");
      const context = contextParts.join(". ");

      let finalPrompt: string | null = null;
      let generatedViaApi = false;
      try {
        const apiPrompt = await generatePrompt({
          purpose: `Return only the final ${selectedType.toLowerCase()} prompt for ${safeSubject}. Do not explain, list steps, or mention that you are crafting a prompt.`,
          context: `${context} The response must be a single prompt the user can paste into an AI model.`,
          style: "concise"
        });
        if (apiPrompt) {
          finalPrompt = apiPrompt.trim();
          generatedViaApi = true;
        }
      } catch (error) {
        console.warn("Prompt generator backend failed, using fallback", error);
      }

      if (!finalPrompt) {
        finalPrompt = generatePromptText({
          promptType: selectedType,
          tone: selectedTone as ToneOption,
          subject: safeSubject,
          constraints: includeConstraint,
          perspective: includePerspective,
          style: includeStyle
        });
      }

      if (!finalPrompt) {
        if (__DEV__) {
          Alert.alert("Prompt Generator", "Failed to generate prompt. Please try again.");
        }
        setIsProcessing(false);
        return;
      }

      const formattedPrompt = formatGeneratedText(finalPrompt);
      setPromptResult(formattedPrompt);
      setTextOutputs((prev) => ({
        ...prev,
        prompt: formattedPrompt
      }));
      const historyEntry: CreatorHistoryEntry = {
        id: uuid(),
        type: "prompt",
        tone: selectedTone,
        topic: safeSubject,
        content: formattedPrompt,
        timestamp: new Date().toISOString()
      };
      persistCreatorHistoryEntry(historyEntry);

      await appendToolHistory({
        id: `prompt-${Date.now()}`,
        tool: "Prompt Generator",
        input: {
          type: selectedType,
          tone: selectedTone,
          subject: safeSubject || "Untitled prompt",
          constraints: includeConstraint ? "on" : "off",
          perspective: includePerspective ? "on" : "off",
          style: includeStyle ? "on" : "off"
        },
        output: { prompt: formattedPrompt },
        summary: `Prompt generated for "${safeSubject.substring(0, 40)}${safeSubject.length > 40 ? "..." : ""}"`,
        timestamp: new Date().toISOString(),
        source: "ai-studio"
      });
    } else {
      const content = await generateContent({ type: contentType, topic, tone });
      if (content) {
        const key = contentType as Exclude<CreatorMode, "image" | "prompt">;
        const formattedContent = formatGeneratedText(content);
        setTextOutputs((prev) => ({
          ...prev,
          [key]: formattedContent
        }));
        const entry: CreatorHistoryEntry = {
          id: uuid(),
          type: key as CreatorMode,
          tone,
          topic,
          content: formattedContent,
          timestamp: new Date().toISOString()
        };
        persistCreatorHistoryEntry(entry);
        const toolHistoryEntry = {
          id: `content-${key}-${Date.now()}`,
          tool: "Content Creator",
          input: {
            type: key,
            tone,
            topic
          },
          output: { contentLength: formattedContent.length },
          summary: `Created ${key} content for "${(topic || "untitled").slice(0, 40)}${(topic || "").length > 40 ? "..." : ""}"`,
        timestamp: new Date().toISOString(),
        source: "ai-studio",
        hiddenFromTools: true
        } as const;
        await appendToolHistory(toolHistoryEntry as any);
      }
    }
    } catch (error: any) {
      console.error('Error generating content:', error);
      // Check if this is a rate limit error (already shown in api.ts, don't show again)
      const errorMessage = error?.message || '';
      const isRateLimitError = errorMessage.includes('daily limit') || 
                               errorMessage.includes("You've reached your daily limit");
      
      if (isRateLimitError) {
        // Rate limit error already shown in api.ts, don't show duplicate alert
        // Just log it
        if (__DEV__) {
          console.log('Rate limit error already shown to user:', errorMessage);
        }
      } else {
        // Check if this is an image-to-image generation error
        if (contentType === "image" && uploadedImageUri) {
          Alert.alert(
            'Image Generation Failed',
            'Image-to-image generation failed. Please try again later.'
          );
        } else {
          // Show error message (error.message should contain the backend error message)
          Alert.alert('Content Generator', error.message ?? "Hmm... I didn't catch that. Mind sending it one more time?");
        }
      }
    } finally {
    setIsProcessing(false);
    }
  };

  const handlePromptCopy = async () => {
    if (!promptResult) {
      return;
    }
    try {
      await Clipboard.setStringAsync(promptResult);
      Alert.alert("Copied", "Prompt copied to clipboard.");
    } catch (error) {
      Alert.alert("Copy Failed", "Unable to copy the prompt. Try again.");
      console.warn("Prompt copy failed", error);
    }
  };

  const handleHistoryCopy = async (entry: CreatorHistoryEntry) => {
    try {
      const contentToCopy = typeof entry.content === "string" ? entry.content : entry.content.join("\n");
      await Clipboard.setStringAsync(contentToCopy);
      Alert.alert("Copied", "Draft copied to clipboard.");
    } catch (error) {
      Alert.alert("Clipboard", "Unable to copy text on this device.");
    }
  };

  const handleSuggestionCopy = async (suggestion: AutomationSuggestion) => {
    try {
      const payload = `${suggestion.title}\n\n${suggestion.summary}\nImpact: ${suggestion.impact}\nEffort: ${suggestion.effort}\nTools: ${suggestion.tools.join(", ")}`;
      await Clipboard.setStringAsync(payload);
      Alert.alert("Copied", "Idea copied to clipboard.");
    } catch (error) {
      Alert.alert("Clipboard", "Unable to copy text on this device.");
    }
  };

  const currentCreatorOutput = useMemo(() => {
    if (contentType === "image" || contentType === "prompt") {
      return "";
    }
    const key = contentType as Exclude<CreatorMode, "image" | "prompt">;
    if (textOutputs[key]) {
      return textOutputs[key];
    }
    const fallback = creatorHistory.find((entry) => entry.type === key);
    const content = fallback?.content ?? "";
    return Array.isArray(content) ? content.join("\n") : content;
  }, [contentType, textOutputs, creatorHistory]);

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

  const handleCommandSelect = async (commandKey: string) => {
    setSelectedCommand(commandKey);
    setCommandPlaybook(null);
    setCommandLoading(true);
    const playbook = await generateAutomationPlaybook({ command: commandKey });
    if (playbook) {
      setCommandPlaybook(playbook);
      persistAutomationState({ selectedCommand: commandKey, commandPlaybook: playbook });
    } else {
      persistAutomationState({ selectedCommand: commandKey, commandPlaybook: null });
    }
    setCommandLoading(false);
  };

  const handleCopyCommand = async () => {
    if (!commandPlaybook) {
      return;
    }
    try {
      // Format the entire playbook content
      let playbookText = `${commandPlaybook.title}\n\n${commandPlaybook.summary}\n\n`;
      playbookText += `Scenario: ${commandPlaybook.scenario}\n\n`;
      
      playbookText += `Steps:\n`;
      commandPlaybook.steps.forEach((step, index) => {
        playbookText += `${index + 1}. ${step.title}\n   ${step.detail}\n\n`;
      });
      
      playbookText += `Recommended tools: ${commandPlaybook.tools.join(", ")}\n\n`;
      playbookText += `Track these metrics: ${commandPlaybook.metrics.join(", ")}\n\n`;
      
      playbookText += `Follow-up actions:\n`;
      commandPlaybook.followUps.forEach((item, index) => {
        playbookText += `• ${item}\n`;
      });
      
      await Clipboard.setStringAsync(playbookText);
      Alert.alert("Copied", "Playbook copied to clipboard.");
    } catch (error) {
      Alert.alert("Copy Failed", "Unable to copy the playbook. Try again.");
    }
  };

  const shareOrSaveImage = useCallback(async (fileUri: string) => {
    let handled = false;
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, {
        dialogTitle: "Share Visual",
        mimeType: "image/png"
      });
      handled = true;
    }

    if (!handled) {
      const permission = await MediaLibrary.requestPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(
          "Permission needed",
          "Allow media access so we can store visuals in your gallery."
        );
        return;
      }
      const asset = await MediaLibrary.createAssetAsync(fileUri);
      await MediaLibrary.createAlbumAsync("InfiNet Visuals", asset, false).catch(() => undefined);
      Alert.alert("Saved", "Image stored in your photo library.");
    }
  }, []);

  const handleDownloadImage = async (uri: string) => {
    setDownloadingImage(uri);
    try {
      const fileName = `infinet-visual-${Date.now()}.png`;

      if (Platform.OS === "web") {
        const doc = typeof document !== "undefined" ? document : null;
        if (!doc) {
          throw new Error("document_unavailable");
        }
        const response = await fetch(uri);
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = doc.createElement("a");
        link.href = url;
        link.download = fileName;
        doc.body.appendChild(link);
        link.click();
        doc.body.removeChild(link);
        URL.revokeObjectURL(url);
        return;
      }

      // Check if we have a cached local URI and verify the file exists
      const cachedLocalUri = imageLocalUris[uri];
      if (cachedLocalUri) {
        try {
          const fileInfo = await FileSystem.getInfoAsync(cachedLocalUri);
          if (fileInfo.exists) {
            // File exists, use it directly
            await shareOrSaveImage(cachedLocalUri);
            return;
          } else {
            // Cached file doesn't exist, remove the mapping and download fresh
            setImageLocalUris((prev) => {
              const next = { ...prev };
              delete next[uri];
              return next;
            });
          }
        } catch (error) {
          // Error checking file, remove mapping and download fresh
          setImageLocalUris((prev) => {
            const next = { ...prev };
            delete next[uri];
            return next;
          });
        }
      }

      // Handle data URLs (base64 images from image-to-image)
      if (uri.startsWith('data:image/')) {
        try {
          // Extract base64 data from data URL
          const base64Data = uri.split(',')[1];
          if (!base64Data) {
            throw new Error('Invalid data URL');
          }
          
          const fsAny = FileSystem as unknown as {
            cacheDirectory?: string | null;
            documentDirectory?: string | null;
          };
          const baseDir = fsAny.cacheDirectory ?? fsAny.documentDirectory ?? null;
          if (!baseDir) {
            throw new Error('No storage directory available');
          }
          
          const normalizedDir = baseDir.endsWith("/") ? baseDir : `${baseDir}/`;
          const tempPath = `${normalizedDir}${fileName}`;
          
          // Write base64 data to file
          await FileSystem.writeAsStringAsync(tempPath, base64Data, {
            encoding: FileSystem.EncodingType.Base64,
          });
          
          await shareOrSaveImage(tempPath);
          
          await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => undefined);
          return;
        } catch (error) {
          console.warn("Failed to save data URL image", error);
          throw error;
        }
      }

      // Handle HTTP/HTTPS URLs
      const fsAny = FileSystem as unknown as {
        cacheDirectory?: string | null;
        documentDirectory?: string | null;
        deleteAsync?: typeof FileSystem.deleteAsync;
      };
      const baseDir = fsAny.cacheDirectory ?? fsAny.documentDirectory ?? null;
      if (!baseDir) {
        Linking.openURL(uri).catch(() =>
          Alert.alert(
            "Download failed",
            "We couldn't access local storage; the image will open in your browser instead."
          )
        );
        return;
      }
      const normalizedDir = baseDir.endsWith("/") ? baseDir : `${baseDir}/`;
      const tempPath = `${normalizedDir}${fileName}`;
      const downloadResult = await FileSystem.downloadAsync(uri, tempPath);

      await shareOrSaveImage(downloadResult.uri);

      await FileSystem.deleteAsync(downloadResult.uri, { idempotent: true }).catch(() => undefined);
    } catch (error) {
      console.warn("Image download failed", error);
      if (Platform.OS === "web") {
        Alert.alert("Download failed", "Unable to save the image in this browser. Try again.");
      } else {
        Alert.alert("Download failed", "We couldn’t save the image. Please try again.");
      }
    } finally {
      setDownloadingImage(null);
    }
  };

  const handleDownloadRequest = (uri: string) => {
    if (!imageLoadStates[uri]) {
      Alert.alert("Rendering in progress", "Please wait until this visual finishes rendering before downloading.");
      return;
    }
    handleDownloadImage(uri);
  };

  const handleImageLoadComplete = (uri: string) => {
    setImageLoadStates((prev) => ({
      ...prev,
      [uri]: true
    }));
  };

  const handleAutomationSuggestions = async () => {
    if (!automationArea.trim()) {
      Alert.alert("Automation Ideas", "Please enter a business area first.");
      return;
    }
    
    setIsProcessing(true);
    const items = await requestAutomationSuggestions(automationArea);
    setSuggestions(items);
    setIsProcessing(false);
    persistAutomationState({ suggestions: items, automationArea });
    
    // Add to tool history
    const toolHistoryEntry = {
      id: `automation-ideas-${Date.now()}`,
      tool: "Automation Insight Center",
      input: { area: automationArea },
      output: { suggestionsCount: items.length },
      timestamp: new Date().toISOString(),
      summary: `Generated automation ideas for: ${automationArea}`,
      source: "ai-studio",
      hiddenFromTools: true
    } as const;
    await appendToolHistory(toolHistoryEntry as any);
  };

  const handleAgentRequest = async () => {
    if (!agentSummary.trim() || !agentContact.trim()) {
      Alert.alert("Missing details", "Please share a quick summary and contact details.");
      return;
    }

    try {
      const requestId = `agent-${Date.now()}`;
      
      // Create agent request
      const agentRequest: AgentRequest = {
        id: requestId,
        summary: agentSummary.trim(),
        idealOutcome: agentUseCase.trim() || undefined,
        contactEmail: agentContact.trim(),
        userId: user?.id,
        status: "pending",
        submittedAt: new Date().toISOString()
      };

      // Save to storage
      const allRequests = await getItem<AgentRequest[]>(StorageKeys.AGENT_REQUESTS) ?? [];
      await saveItem(StorageKeys.AGENT_REQUESTS, [...allRequests, agentRequest]);

      // Add to project history so it shows in Recent Activity
      await appendProjectHistory({
        id: `agent-history-${requestId}`,
        action: "Agent Request Submitted",
        input: {
          summary: agentSummary.trim(),
          idealOutcome: agentUseCase.trim() || "",
          contactEmail: agentContact.trim()
        },
        output: {},
        timestamp: new Date().toISOString(),
        summary: `Submitted agent request: ${agentSummary.substring(0, 50)}${agentSummary.length > 50 ? "..." : ""}`,
        userId: user?.id
      });

      // Add to tool history
      const toolHistoryEntry = {
        id: `agent-request-${requestId}`,
        tool: "Request an InfiNet Agent",
        input: {
          summary: agentSummary.trim(),
          idealOutcome: agentUseCase.trim() || "",
          contactEmail: agentContact.trim()
        },
        output: { status: "pending" },
        timestamp: new Date().toISOString(),
        summary: `Submitted agent request: ${agentSummary.substring(0, 50)}${agentSummary.length > 50 ? "..." : ""}`,
        source: "ai-studio",
        hiddenFromTools: true
      } as const;
      await appendToolHistory(toolHistoryEntry as any);

      // Create notification for user (notification disabled - user requested to stop Automate section notifications)
      // pushNotification({
      //   id: `user-agent-${requestId}`,
      //   type: "Automation",
      //   title: "Agent request received",
      //   description: `Your request has been submitted. We'll reach out to ${agentContact} shortly.`,
      //   timestamp: new Date().toISOString()
      // }).catch(() => undefined);

      // Create admin notification (will appear in adminNotifications) (notification disabled - user requested to stop Automate section notifications)
      // pushNotification({
      //   id: `admin-agent-${requestId}`,
      //   type: "Automation",
      //   title: "New Agent Request",
      //   description: `${agentContact} requested an InfiNet Agent: ${agentSummary.substring(0, 50)}${agentSummary.length > 50 ? "..." : ""}`,
      //   timestamp: new Date().toISOString(),
      //   userId: user?.id,
      //   userEmail: agentContact,
      //   source: "ai-studio" // This will make it appear in adminNotifications
      // }).catch(() => undefined);

    setAgentSummary("");
    setAgentUseCase("");
      setAgentContact("");
    Alert.alert("Request submitted", "Our AI agent squad will reach out shortly!");
    } catch (error) {
      console.error("Failed to submit agent request:", error);
      Alert.alert("Error", "Failed to submit request. Please try again.");
    }
  };

  const tabs = useMemo(
    () => [
      { key: "chat", label: "Assistant" },
      { key: "content", label: "Creator" },
      { key: "automation", label: "Automate" }
    ],
    []
  );

  const commandPalette = useMemo(
    () => [
      {
        key: "onboarding",
        title: "Onboard New Leads",
        description: "Capture and qualify leads, schedule intros, and alert sales",
        icon: "rocket-outline"
      },
      {
        key: "support-escalation",
        title: "Escalate Support",
        description: "Auto-triage urgent tickets, open war-rooms, keep clients updated",
        icon: "alert-circle-outline"
      },
      {
        key: "revenue-ops",
        title: "Recover Revenue",
        description: "Revive stalled deals and overdue invoices with smart nudges",
        icon: "cash-outline"
      },
      {
        key: "customer-retention",
        title: "Retain Customers",
        description: "Identify at-risk accounts and trigger retention campaigns",
        icon: "heart-outline"
      },
      {
        key: "content-distribution",
        title: "Distribute Content",
        description: "Auto-publish blog posts and social updates across channels",
        icon: "share-social-outline"
      },
      {
        key: "data-sync",
        title: "Sync Data",
        description: "Keep your project's CRM, email, and tools in perfect sync",
        icon: "sync-outline"
      }
    ],
    []
  );

  const chatListData = useMemo<ChatListItem[]>(() => {
    const keyCounts = new Map<string, number>();
    return aiChatMessages.map((message, index) => {
      const normalizedId = (message.id ?? "").trim();
      const baseKey =
        normalizedId.length > 0
          ? normalizedId
          : `${message.timestamp ?? "chat-message"}-${index}`;
      const seenCount = keyCounts.get(baseKey) ?? 0;
      keyCounts.set(baseKey, seenCount + 1);
      const uniqueKey = seenCount === 0 ? baseKey : `${baseKey}-${seenCount}`;
      return { ...message, _key: uniqueKey };
    });
  }, [aiChatMessages]);

  const MetaTag = ({ label }: { label: string }) => (
    <View style={styles.metaTag}>
      <Text style={styles.metaTagLabel}>{label}</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={
        Platform.OS === "ios" 
          ? insets.top - 75
          : (insets.bottom || 0) - 75
      }
    >
      <View style={styles.tabRow}>
        {tabs.map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tabButton, activeTab === tab.key && styles.activeTab]}
            onPress={() => setActiveTab(tab.key as Tab)}
          >
            <Text style={[styles.tabLabel, activeTab === tab.key && styles.activeTabLabel]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.infoIconRow}>
        {tabs.map((tab) => (
          <View key={`info-${tab.key}`} style={styles.infoIconSlot}>
            {activeTab === tab.key ? (
              <TouchableOpacity
                onPress={() => setShowInfoTooltip(true)}
                style={styles.infoIconButton}
              >
                <Ionicons name="information-circle" size={24} color="#3B8FFF" />
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
      </View>

      <Modal
        visible={showInfoTooltip}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowInfoTooltip(false)}
      >
        <TouchableWithoutFeedback onPress={() => setShowInfoTooltip(false)}>
          <View style={styles.tooltipOverlay}>
            <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
              <View style={styles.tooltipContainer}>
                <Text style={styles.tooltipText}>
                  AI-generated responses produced across AI Studio, Creator Tools, and Automate may be inaccurate. Use at your own discretion.
                </Text>
                <TouchableOpacity
                  style={styles.tooltipCloseButton}
                  onPress={() => setShowInfoTooltip(false)}
                >
                  <Ionicons name="close" size={20} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <View key="tab-content-wrapper" style={{ flex: 1 }}>
      {activeTab === "chat" ? (
        <View key="chat-tab" style={styles.chatContainer}>
          <FlatList
            ref={flatListRef}
            data={chatListData}
            keyExtractor={(item) => item._key}
            contentContainerStyle={styles.chatList}
            onScroll={(event) => {
              const offset = event.nativeEvent.contentOffset.y;
              const contentHeight = event.nativeEvent.contentSize.height;
              const layoutHeight = event.nativeEvent.layoutMeasurement.height;
              setChatScrollOffset(offset);
              // Show scroll to bottom button if scrolled up more than 200px from bottom
              const distanceFromBottom = contentHeight - layoutHeight - offset;
              setShowScrollToBottom(distanceFromBottom > 200);
            }}
            scrollEventThrottle={16}
            onScrollToIndexFailed={(info) => {
              // Fallback if scrollToIndex fails (e.g., item not rendered yet)
              setTimeout(() => {
                flatListRef.current?.scrollToEnd({ animated: true });
              }, 100);
            }}
            onContentSizeChange={(contentWidth, contentHeight) => {
              const previousHeight = previousContentHeightRef.current;
              chatListHeightRef.current = contentHeight;
              
              // Only auto-scroll to bottom if:
              // 1. Not restoring scroll position
              // 2. Content actually grew (new message added)
              // 3. User is near bottom (within 100px) or should auto-scroll
              if (!isRestoringScrollRef.current && shouldAutoScrollRef.current && contentHeight > previousHeight) {
                const currentOffset = chatScrollOffset;
                const layoutHeight = Dimensions.get('window').height * 0.7; // Approximate visible height
                const distanceFromBottom = contentHeight - layoutHeight - currentOffset;
                
                // Only auto-scroll if user is near bottom (within 100px)
                if (distanceFromBottom < 100) {
                  setTimeout(() => {
                    if (!isRestoringScrollRef.current && shouldAutoScrollRef.current) {
                      flatListRef.current?.scrollToEnd({ animated: true });
                    }
                  }, 100);
                }
              }
              
              // Update previous height for next comparison
              previousContentHeightRef.current = contentHeight;
            }}
            renderItem={({ item }) => {
              const isTyping = typingMessages.has(item.id);
              const displayedTextForAnimation = displayedTexts[item.id];
              const displayedText = item.sender === "assistant" 
                ? (displayedTextForAnimation !== undefined && displayedTextForAnimation !== "" 
                    ? displayedTextForAnimation 
                    : item.content)
                : item.content;
              const showTypingIndicator = item.sender === "assistant" && isTyping && displayedTextForAnimation === "";
              const isVoiceMessage = !!(item.audioUri || item.transcribedText);
              const isPlaying = playingAudioId === item.id;
              
              return (
                <View
                  style={[
                    styles.messageBubble,
                    item.sender === "assistant" ? styles.assistantBubble : styles.userBubble
                  ]}
                >
                  {showTypingIndicator ? (
                    <TypingIndicator styles={styles} />
                  ) : (
                    <>
                      {isVoiceMessage && item.audioUri && (
                        <TouchableOpacity
                          style={styles.voicePlayButton}
                          onPress={() => item.audioUri && playAudio(item.audioUri, item.id)}
                        >
                          <Ionicons 
                            name={isPlaying ? "pause" : "play"} 
                            size={16} 
                            color={item.sender === "assistant" ? colors.textPrimary : (isDark ? "#000000" : colors.textPrimary)} 
                          />
                          <Text style={[
                            styles.voicePlayButtonText,
                            item.sender === "assistant" ? styles.assistantText : styles.userText
                          ]}>
                            {isPlaying ? "Playing..." : "Play"}
                          </Text>
                        </TouchableOpacity>
                      )}
                      <MarkdownText
                        style={[
                          styles.messageText,
                          item.sender === "assistant" ? styles.assistantText : styles.userText
                        ]}
                      >
                        {displayedText + (item.sender === "assistant" && isTyping && displayedText.length > 0 && displayedText !== item.content ? '|' : '')}
                      </MarkdownText>
                    </>
                  )}
                  {!isTyping && (
                    <Text style={styles.messageTimestamp}>
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </Text>
                  )}
                </View>
              );
            }}
          />
          <View style={styles.composer}>
            {isRecording && (
              // Show delete icon when recording (on the left side)
              <TouchableOpacity 
                style={[
                  styles.deleteRecordingButton,
                  isIPadPro13 && { 
                    transform: [{ translateY: -15 }] // Lift up by 5mm (19 points) for iPad Pro 13 to match send/record button height
                  },
                  activeTab === "chat" && isIPhone11ProMax && { 
                    transform: [{ translateY: -6 }] // Move down by 1mm (3 points) for iPhone 11 Pro Max to match send/record button height
                  },
                  activeTab === "chat" && isIPhone67 && { 
                    transform: [{ translateY: -22 }] // Lift up by 9mm (26 points) for iPhone 6S and 7 to match send/record button height
                  }
                ]} 
                onPress={cancelRecording}
              >
                <Ionicons name="trash-outline" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            )}
            <View style={[
              styles.inputContainer,
              isIPadPro13 && { 
                transform: [{ translateY: -15 }] // Lift up by 5mm (19 points) for iPad Pro 13 when keyboard pops up: original 4 down becomes 15 up
              },
              activeTab === "chat" && isIPhone11ProMax && { 
                transform: [{ translateY: -6 }] // Move down by 1mm (3 points) for iPhone 11 Pro Max in Assistant section: changed from -9 to -6
              },
              activeTab === "chat" && isIPhone67 && { 
                transform: [{ translateY: -22 }] // Lift up by 9mm (26 points) for iPhone 6S and 7: original 4 down becomes 22 up (net +26 points = 9mm)
              }
            ]}>
            <TextInput
              style={[
                  styles.chatInput,
                { 
                  textAlign: placeholderLanguage === "ar" ? "right" : "left",
                    writingDirection: placeholderLanguage === "ar" ? "rtl" : "ltr"
                }
              ]}
              placeholder={placeholderLanguage === "ar" ? "اسأل أي شيء" : "Ask anything"}
              placeholderTextColor={placeholderColor}
              value={input}
              onChangeText={handleInputChange}
              onSubmitEditing={handleSend}
              returnKeyType="send"
              onFocus={() => {
                // Scroll to show the full last assistant message when input is focused
                setTimeout(() => {
                  // Find the last assistant message
                  let lastAssistantIndex = -1;
                  for (let i = aiChatMessages.length - 1; i >= 0; i--) {
                    if (aiChatMessages[i].sender === "assistant") {
                      lastAssistantIndex = i;
                      break;
                    }
                  }
                  
                  if (lastAssistantIndex >= 0) {
                    // Scroll to the last assistant message with viewPosition 0.3
                    // This positions it higher up (30% from top) so the full message is visible above keyboard
                    flatListRef.current?.scrollToIndex({
                      index: lastAssistantIndex,
                      animated: true,
                      viewPosition: 0.3 // Position higher to show full message above keyboard
                    });
                    // Also scroll to end after a delay to ensure we're at the bottom
                    // This ensures the full conversation context is visible
                    setTimeout(() => {
                      flatListRef.current?.scrollToEnd({ animated: true });
                    }, 300);
                  } else {
                    // Fallback to scrolling to end if no assistant message found
                    flatListRef.current?.scrollToEnd({ animated: true });
                  }
                }, 200);
              }}
            />
            </View>
            {input.trim().length > 0 ? (
              // Show send button when user is typing
                <TouchableOpacity 
                  style={[
                    styles.sendButton,
                    isIPadPro13 && { 
                      transform: [{ translateY: -15 }, { translateX: 6 }] // Lift up by 5mm (19 points) for iPad Pro 13: original 4 down becomes 15 up, preserve 6 right
                    },
                    activeTab === "chat" && isIPhone11ProMax && { 
                      transform: [{ translateY: -6 }, { translateX: 6 }] // Move down by 1mm (3 points) for iPhone 11 Pro Max in Assistant section: changed from -9 to -6, preserve 6 right
                    },
                    activeTab === "chat" && isIPhone67 && { 
                      transform: [{ translateY: -22 }, { translateX: 6 }] // Lift up by 9mm (26 points) for iPhone 6S and 7: original 4 down becomes 22 up (net +26 points = 9mm), preserve 6 right
                    }
                  ]} 
                  onPress={handleSend}
                >
                  <Ionicons name="send" size={18} color={isDark ? "#000000" : colors.textPrimary} />
              </TouchableOpacity>
            ) : (
              // Show voice button when input is empty
              <TouchableOpacity 
                style={[
                    styles.voiceButton,
                    isIPadPro13 && { 
                      transform: [{ translateY: -15 }, { translateX: 6 }] // Lift up by 5mm (19 points) for iPad Pro 13: original 4 down becomes 15 up, preserve 6 right
                    },
                    activeTab === "chat" && isIPhone11ProMax && { 
                      transform: [{ translateY: -6 }, { translateX: 6 }] // Move down by 1mm (3 points) for iPhone 11 Pro Max in Assistant section: changed from -9 to -6, preserve 6 right
                    },
                    activeTab === "chat" && isIPhone67 && { 
                      transform: [{ translateY: -22 }, { translateX: 6 }] // Lift up by 9mm (26 points) for iPhone 6S and 7: original 4 down becomes 22 up (net +26 points = 9mm), preserve 6 right
                    },
                  isRecording && styles.voiceButtonRecording
                ]} 
                onPress={isRecording ? stopRecording : startRecording}
                disabled={isRecording && !audioRecorder.isRecording}
              >
                {isRecording ? (
                  <VoiceWaves styles={styles} />
                ) : (
                <Ionicons name="mic" size={18} color={isDark ? "#000000" : colors.textPrimary} />
                )}
              </TouchableOpacity>
            )}
          </View>
          {showScrollToBottom && (
            <TouchableOpacity
              style={styles.scrollToBottomButton}
              onPress={() => {
                flatListRef.current?.scrollToEnd({ animated: true });
              }}
            >
              <Ionicons name="arrow-down" size={20} color={isDark ? "#000000" : colors.textPrimary} />
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {activeTab === "content" ? (
        <ScrollView
          key="content-tab"
          ref={contentScrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled={true}
        >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View>
          <FormCard
            title={contentType === "image" ? "Create Unique Visuals" : contentType === "prompt" ? "Create Professional Prompts" : "Create Branded Content"}
            description={contentType === "image" ? "Design custom unique visuals—choose your format, define the topic, and let our creative InfiNet AI do the work" : contentType === "prompt" ? "Craft high quality prompts—choose a format,\nset a topic, and let our powerful InfiNet AI\ncreate effective results" : "Channel InfiNet Energy! Choose a format—including our new Visuals Creator—guide the topic, and let AI do the heavy lifting"}
          >
            <View key="content-form-wrapper">
            <View style={styles.segmentRow}>
              {(["blog", "social", "prompt", "image"] as const).map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[styles.segmentButton, contentType === type && styles.segmentActive]}
                  onPress={() => {
                    setContentType(type);
                    // Clear uploaded image when switching away from image type
                    if (type !== "image") {
                      setUploadedImageUri(null);
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.segmentLabel,
                      contentType === type && styles.segmentLabelActive
                    ]}
                  >
                    {type === "blog"
                      ? "Blog"
                      : type === "social"
                      ? "Social"
                      : type === "prompt"
                      ? "Prompt"
                      : "Image"}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

      {contentType === "prompt" ? (
              <>
                {renderPills(
                  "Prompt Type",
                  PROMPT_TYPE_OPTIONS,
                  promptType,
                  (option) => setPromptType((current) => (current === option ? "" : option)),
                  "Let the generator pick a category or tap one below"
                )}
                {renderPills(
                  "Tone",
                  TONE_OPTIONS,
                  promptTone,
                  (option) => setPromptTone((current) => (current === option ? "" : option)),
                  "Tap a tone or leave it on random for blended tones"
                )}
                <Text style={styles.promptOptionalLabel}>Guide the generator with your own subject</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Investment strategy for small firm"
                  placeholderTextColor={placeholderColor}
                  value={promptObjective}
                  onChangeText={setPromptObjective}
                  onFocus={() => {
                    setTimeout(() => {
                      contentScrollRef.current?.scrollTo({ y: 250, animated: true });
                    }, 200);
                  }}
                />
                <View style={styles.toggleRow}>
                  <TouchableOpacity
                    style={[styles.toggleButton, includeConstraint ? styles.toggleButtonActive : null]}
                    onPress={() => setIncludeConstraint((prev) => !prev)}
                  >
                    <Text
                      style={[styles.toggleLabel, includeConstraint ? styles.toggleLabelActive : null]}
                    >
                      {includeConstraint ? "Constraints On" : "Constraints Off"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.toggleButton, includePerspective ? styles.toggleButtonActive : null]}
                    onPress={() => setIncludePerspective((prev) => !prev)}
                  >
                    <Text
                      style={[styles.toggleLabel, includePerspective ? styles.toggleLabelActive : null]}
                    >
                      {includePerspective ? "Perspective On" : "Perspective Off"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.toggleButton, includeStyle ? styles.toggleButtonActive : null]}
                    onPress={() => setIncludeStyle((prev) => !prev)}
                  >
                    <Text
                      style={[styles.toggleLabel, includeStyle ? styles.toggleLabelActive : null]}
                    >
                      {includeStyle ? "Style On" : "Style Off"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                {contentType === "image" && !uploadedImageUri && (
                  <>
                    <Text style={styles.fieldLabel}>Art Direction / Style</Text>
                <TextInput
                  style={styles.input}
                      placeholder="e.g. Neon, isometric, 3D clay"
                  placeholderTextColor={placeholderColor}
                  value={tone}
                  onChangeText={setTone}
                />
                  </>
                )}
                {contentType !== "image" && (
                  <>
                    <Text style={styles.fieldLabel}>Tone / Vibe</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Confident, playful, authoritative"
                      placeholderTextColor={placeholderColor}
                      value={tone}
                      onChangeText={setTone}
                    />
                  </>
                )}

                <Text style={styles.fieldLabel}>Topic / Idea</Text>
                <TextInput
                  style={[styles.input, styles.multilineInput]}
                  placeholder={
                    contentType === "image"
                      ? uploadedImageUri
                        ? "e.g. Make it more colorful, change the background to sunset, add more details"
                        : "e.g. Epic space battle with starships"
                      : contentType === "social"
                      ? "e.g. New product post for Instagram"
                      : contentType === "blog"
                      ? "e.g. Tips for startup growth and strategy"
                      : "e.g. What should we write about"
                  }
                  placeholderTextColor={placeholderColor}
                  value={topic}
                  onChangeText={setTopic}
                  multiline
                  onFocus={() => {
                    setTimeout(() => {
                      contentScrollRef.current?.scrollTo({ y: 150, animated: true });
                    }, 200);
                  }}
                />
                
                {contentType === "image" && (
                  <View style={styles.imageUploadSection}>
                    {uploadedImageUri ? (
                      <View style={styles.uploadedImageContainer}>
                        <Image source={{ uri: uploadedImageUri }} style={styles.uploadedImagePreview} />
                        <TouchableOpacity 
                          style={styles.removeImageButton}
                          onPress={handleRemoveUploadedImage}
                        >
                          <Ionicons name="close-circle" size={24} color="#FF3B30" />
                        </TouchableOpacity>
                        <Text style={styles.uploadedImageLabel}>Image uploaded - Image to Image mode</Text>
                      </View>
                    ) : (
                      <TouchableOpacity 
                        style={styles.uploadImageButton}
                        onPress={handleImageUpload}
                      >
                        <Ionicons name="image-outline" size={20} color={colors.textPrimary} />
                        <Text style={styles.uploadImageButtonText}>Upload Image (Image to Image)</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </>
            )}

            <TouchableOpacity
              style={[styles.primaryButton, isProcessing && styles.buttonDisabled]}
              onPress={handleGenerateContent}
              disabled={isProcessing}
            >
              <Text style={styles.primaryButtonLabel}>
                {isProcessing
                  ? "Creating..."
                  : contentType === "image"
                  ? "Create Visuals"
                  : contentType === "prompt"
                  ? "Generate Prompt"
                  : "Create Content"}
              </Text>
            </TouchableOpacity>

            {contentType === "prompt" && promptResult ? (
              <View style={styles.resultCard}>
                <Text style={styles.promptBody}>{promptResult}</Text>
                <TouchableOpacity style={styles.copyButton} onPress={handlePromptCopy}>
                  <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
                  <Text style={styles.copyButtonLabel}>Copy Prompt</Text>
                </TouchableOpacity>
              </View>
            ) : contentType !== "image" && contentType !== "prompt" &&
            currentCreatorOutput.length ? (
              <View style={styles.resultCard}>
                <SectionHeader title="AI Draft" subtitle="Feel free to edit before publishing" />
                <Text style={styles.resultText}>
                  {currentCreatorOutput}
                </Text>
                <TouchableOpacity
                  style={styles.copyButton}
                  onPress={async () => {
                    try {
                      await Clipboard.setStringAsync(currentCreatorOutput);
                      Alert.alert("Copied", "Draft copied to clipboard.");
                    } catch (error) {
                      Alert.alert("Clipboard", "Unable to copy text on this device.");
                    }
                  }}
                >
                  <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
                  <Text style={styles.copyButtonLabel}>Copy Content</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {contentType === "image" && imageOutputs.length > 0 ? (
              <View style={styles.imageResultCard}>
                <SectionHeader
                  title="AI Image Concepts"
                  subtitle="Click Download to save renders directly to your gallery"
                />
                <View style={styles.imageGrid}>
                  {imageOutputs.map((uri) => {
                    const isLoading = downloadingImage === uri;
                    const isReady = !!imageLoadStates[uri];
                    return (
                      <View key={uri} style={styles.generatedImageWrapper}>
                        <Image
                          source={{ uri: imageLocalUris[uri] || uri }}
                          style={styles.generatedImage}
                          onLoadEnd={() => handleImageLoadComplete(uri)}
                        />
                        <TouchableOpacity
                          style={styles.downloadBadge}
                          onPress={() => handleDownloadRequest(uri)}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={isLoading ? "time-outline" : "arrow-down-circle-outline"}
                            size={16}
                            color={isDark ? "#000000" : colors.surface}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.downloadButton,
                            isLoading && styles.downloadButtonDisabled
                          ]}
                          onPress={() => handleDownloadRequest(uri)}
                          disabled={isLoading}
                        >
                          <Text style={[styles.downloadButtonLabel, { color: isDark ? "#000000" : colors.textPrimary }]}>
                            {isLoading ? "Saving..." : isReady ? "Download" : "Rendering..."}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}
            </View>
          </FormCard>
            </View>
          </TouchableWithoutFeedback>

          {creatorHistory.length > 0 ? (
            <View style={styles.historyCard}>
              <SectionHeader
                title="Creator History"
                subtitle="Scroll to reuse previous drafts"
              />
              <View style={styles.historyScroll}>
                <ScrollView 
                  style={{ flex: 1 }}
                  contentContainerStyle={styles.historyScrollContent}
                  nestedScrollEnabled={true}
                  scrollEnabled={true}
                  showsVerticalScrollIndicator={true}
                  bounces={true}
                  keyboardShouldPersistTaps="handled"
                  removeClippedSubviews={false}
                >
                {creatorHistory.map((entry) => (
                  <View key={entry.id} style={styles.historyItem}>
                    <View style={styles.historyItemHeader}>
                      <Text style={styles.historyItemTitle}>
                        {entry.type === "blog"
                          ? "Blog Draft"
                          : entry.type === "social"
                          ? "Social Draft"
                          : entry.type === "image"
                          ? "Image"
                          : "Prompt"}
                      </Text>
                      <Text style={styles.historyItemTimestamp}>
                        {new Date(entry.timestamp).toLocaleString()}
                      </Text>
                    </View>
                    <Text style={styles.historyItemMeta}>
                      {(entry.type === "prompt" ? "Objective" : "Topic") + ": "} 
                      {entry.topic || "Untitled"}
                    </Text>
                    {entry.tone ? (
                      <Text style={styles.historyItemMeta}>Tone: {entry.tone}</Text>
                    ) : null}
                    {entry.type === "image" && Array.isArray(entry.content) ? (
                      <View style={styles.historyImageGrid}>
                        {entry.content.slice(0, 3).map((uri, idx) => (
                          <Image
                            key={idx}
                            source={{ uri: imageLocalUris[uri] || uri }}
                            style={styles.historyImageThumbnail}
                            onLoadEnd={() => handleImageLoadComplete(uri)}
                          />
                        ))}
                      </View>
                    ) : (
                      <Text style={styles.historyItemContent}>{typeof entry.content === "string" ? entry.content : ""}</Text>
                    )}
                    {entry.type === "image" ? (
                      <TouchableOpacity 
                        style={styles.copyButton} 
                        onPress={async () => {
                          if (!Array.isArray(entry.content) || entry.content.length === 0) return;
                          // Check if images are ready
                          const allReady = entry.content.every(uri => imageLoadStates[uri]);
                          if (!allReady) {
                            Alert.alert("Rendering in progress", "Please wait for the image to finish rendering before downloading.");
                            return;
                          }
                          // Download first image (or all if needed)
                          const uriToDownload = entry.content[0];
                          await handleDownloadRequest(uriToDownload);
                        }}
                      >
                        <Ionicons name="download-outline" size={16} color={colors.textPrimary} />
                        <Text style={styles.copyButtonLabel}>Download</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity style={styles.copyButton} onPress={() => handleHistoryCopy(entry)}>
                        <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
                        <Text style={styles.copyButtonLabel}>Copy</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
                </ScrollView>
              </View>
            </View>
          ) : null}
        </ScrollView>
      ) : null}

      {activeTab === "automation" ? (
        <ScrollView
          key="automation-tab"
          ref={automationScrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.commandSection}>
            <SectionHeader
              title="Open InfiNet AI on WhatsApp"
              subtitle="Continue your conversation and create images directly through WhatsApp"
            />
            <TouchableOpacity
              style={styles.whatsappButton}
              onPress={() => {
                // Open WhatsApp with a minimal trigger message that will be ignored
                // This allows the AI to send greeting automatically when chat opens
                const triggerMessage = " "; // Single space - will trigger greeting but be ignored
                const encodedMessage = encodeURIComponent(triggerMessage);
                const whatsappUrl = `https://wa.me/17473508060?text=${encodedMessage}`;
                Linking.openURL(whatsappUrl).catch(() => {
                  Alert.alert("Error", "Unable to open WhatsApp");
                });
              }}
            >
              <Ionicons name="logo-whatsapp" size={24} color="#FFFFFF" />
              <Text style={styles.whatsappButtonText}>Open InfiNet AI</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.commandSection}>
            <SectionHeader
              title="Automation Insight Center"
              subtitle="Launch ready-to-run blueprints for your operations team"
            />
            <View style={styles.commandGrid}>
              {commandPalette.map((command) => {
                const isActive = selectedCommand === command.key;
                return (
                  <View
                    key={command.key}
                    style={[
                      styles.commandButton,
                      isActive && styles.commandButtonActive
                    ]}
                  >
                    <RippleButton
                      style={styles.commandButtonInner}
                    onPress={() => handleCommandSelect(command.key)}
                    disabled={commandLoading && !isActive}
                  >
                    <Ionicons
                      name={command.icon as keyof typeof Ionicons.glyphMap}
                      size={20}
                      color="#00EB00"
                      style={styles.commandButtonIcon}
                    />
                    <Text style={styles.commandButtonTitle}>{command.title}</Text>
                    <Text style={styles.commandButtonDescription}>{command.description}</Text>
                    {isActive && commandLoading ? (
                      <ActivityIndicator size="small" color={colors.textPrimary} />
                    ) : null}
                  </RippleButton>
                  </View>
                );
              })}
            </View>

            {commandLoading ? (
              <View style={styles.playbookPlaceholder}>
                <ActivityIndicator size="large" color={colors.electricBlue} />
                <Text style={styles.playbookPlaceholderText}>
                  Building your automation playbook…
                </Text>
              </View>
            ) : commandPlaybook ? (
              <View style={styles.playbookCard}>
                <Text style={styles.playbookTitle}>{commandPlaybook.title}</Text>
                <Text style={styles.playbookSummary}>{commandPlaybook.summary}</Text>
                <View style={styles.playbookMetaRow}>
                  <MetaTag label={`Scenario: ${commandPlaybook.scenario}`} />
                </View>
                <Text style={styles.playbookHeading}>Steps</Text>
                {commandPlaybook.steps.map((step) => (
                  <View key={step.title} style={styles.playbookStep}>
                    <Ionicons name="checkmark-circle-outline" size={18} color="#00EB00" />
                    <View style={styles.playbookStepBody}>
                      <Text style={styles.playbookStepTitle}>{step.title}</Text>
                      <Text style={styles.playbookStepDetail}>{step.detail}</Text>
                    </View>
                  </View>
                ))}
                <View style={styles.playbookMetaGroup}>
                  <Text style={styles.playbookHeading}>Recommended tools</Text>
                  <View style={styles.playbookChipRow}>
                    {commandPlaybook.tools.map((tool) => (
                      <MetaTag key={tool} label={tool} />
                    ))}
                  </View>
                </View>
                <View style={styles.playbookMetaGroup}>
                  <Text style={styles.playbookHeading}>Track these metrics</Text>
                  <View style={styles.playbookChipRow}>
                    {commandPlaybook.metrics.map((metric) => (
                      <MetaTag key={metric} label={metric} />
                    ))}
                  </View>
                </View>
                <View style={styles.playbookMetaGroup}>
                  <Text style={styles.playbookHeading}>Follow-up actions</Text>
                  {commandPlaybook.followUps.map((item) => (
                    <View key={item} style={styles.followUpRow}>
                      <Ionicons name="arrow-forward-outline" size={16} color={colors.electricBlue} />
                      <Text style={styles.followUpText}>{item}</Text>
                    </View>
                  ))}
                </View>
                <TouchableOpacity style={styles.copyButton} onPress={handleCopyCommand}>
                  <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
                  <Text style={styles.copyButtonLabel}>Copy Command</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.playbookPlaceholder}>
                <Animated.View
                  style={{
                    transform: [{ translateY: arrowBounceAnim }],
                  }}
                >
                  <Ionicons name="arrow-up-outline" size={22} color={colors.electricBlue} />
                </Animated.View>
                <Text style={styles.playbookPlaceholderText}>
                  Tap a command to generate an implementation-ready playbook.
                </Text>
              </View>
            )}
          </View>

          <FormCard
            title="Automation Ideas"
            description="Share your focus area to unlock AI-powered automation roadmaps"
          >
            <Text style={styles.fieldLabel}>Business Area</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Billing, onboarding, marketing"
              placeholderTextColor={placeholderColor}
              value={automationArea}
              onChangeText={setAutomationArea}
              onFocus={() => {
                setTimeout(() => {
                  automationScrollRef.current?.scrollTo({ y: 300, animated: true });
                }, 400);
              }}
            />

            <TouchableOpacity
              style={[styles.primaryButton, isProcessing && styles.buttonDisabled]}
              onPress={handleAutomationSuggestions}
              disabled={isProcessing}
            >
              <Text style={styles.primaryButtonLabel}>
                {isProcessing ? "Analyzing..." : "Get Suggestions"}
              </Text>
            </TouchableOpacity>

            {suggestions.map((suggestion) => (
              <View key={suggestion.id} style={styles.suggestionCard}>
                <Text style={styles.suggestionTitle}>{suggestion.title}</Text>
                <Text style={styles.suggestionSummary}>{suggestion.summary}</Text>
                <View style={styles.suggestionMeta}>
                  <MetaTag label={`Impact: ${suggestion.impact}`} />
                  <MetaTag label={`Effort: ${suggestion.effort}`} />
                  <MetaTag label={`Tools: ${suggestion.tools.join(", ")}`} />
                </View>
                <TouchableOpacity style={styles.copyButton} onPress={() => handleSuggestionCopy(suggestion)}>
                  <Ionicons name="copy-outline" size={16} color={colors.textPrimary} />
                  <Text style={styles.copyButtonLabel}>Copy Idea</Text>
                </TouchableOpacity>
              </View>
            ))}
          </FormCard>

          <FormCard
            title="Request an InfiNet Agent"
            description="Need human backup? Summarize the automation or project challenge and we will loop in the right InfiNet specialist"
          >
            <Text style={styles.fieldLabel}>Summary</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              placeholder="e.g. Tell us what you need help with"
              placeholderTextColor={placeholderColor}
              value={agentSummary}
              onChangeText={setAgentSummary}
              multiline
            />

            <Text style={styles.fieldLabel}>Ideal Outcome</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              placeholder="e.g. How will you measure success"
              placeholderTextColor={placeholderColor}
              value={agentUseCase}
              onChangeText={setAgentUseCase}
              multiline
              onFocus={() => {
                setTimeout(() => {
                  automationScrollRef.current?.scrollToEnd({ animated: true });
                }, 500);
              }}
            />

            <Text style={styles.fieldLabel}>Contact Email</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. you@company.com"
              placeholderTextColor={placeholderColor}
              autoCapitalize="none"
              value={agentContact}
              onChangeText={setAgentContact}
              onFocus={() => {
                setTimeout(() => {
                  automationScrollRef.current?.scrollToEnd({ animated: true });
                }, 500);
              }}
            />

            <TouchableOpacity style={styles.secondaryButton} onPress={handleAgentRequest}>
              <Ionicons name="sparkles" size={18} color={isDark ? "#000000" : colors.textPrimary} />
              <Text style={styles.secondaryButtonLabel}>Submit Request</Text>
            </TouchableOpacity>
          </FormCard>
        </ScrollView>
      ) : null}
      </View>
    </KeyboardAvoidingView>
  );
};

const createStyles = (colors: ReturnType<typeof getColors>, isDark: boolean) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    overflow: "visible"
  },
  infoIconRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: -spacing.xl,
    marginBottom: spacing.xs
  },
  infoIconSlot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  infoIconButton: {
    padding: spacing.xs,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 100,
    zIndex: 100,
    backgroundColor: "transparent",
    transform: [{ translateY: spacing.xs * 1.75 }]
  },
  tabRow: {
    flexDirection: "row",
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    margin: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: isDark ? colors.surface : "#E7F8FF",
    borderRadius: radius.lg,
    zIndex: 1,
    borderWidth: 1,
    borderColor: colors.electricBlue
  },
  tabButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "transparent",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2
  },
  activeTab: {
    backgroundColor: colors.electricGreen,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6
  },
  tabLabel: {
    color: isDark ? "#FFFFFF" : colors.textSecondary,
    fontWeight: "600"
  },
  activeTabLabel: {
    color: isDark ? "#000000" : colors.textPrimary
  },
  chatContainer: {
    flex: 1
  },
  chatList: {
    padding: spacing.lg,
    paddingBottom: spacing.lg + 100
  },
  messageBubble: {
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    maxWidth: "85%"
  },
  assistantBubble: {
    backgroundColor: colors.surface,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: `${colors.electricBlue}40`
  },
  userBubble: {
    backgroundColor: colors.electricBlue,
    alignSelf: "flex-end",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md
  },
  messageText: {
    fontSize: 14
  },
  assistantText: {
    color: colors.textPrimary
  },
  userText: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "600"
  },
  messageTimestamp: {
    marginTop: spacing.xs,
    fontSize: 10,
    color: colors.textSecondary,
    textAlign: "right"
  },
  voiceWavesContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    height: 20,
  },
  voiceWave: {
    width: 3,
    backgroundColor: colors.textPrimary,
    borderRadius: 2,
    minHeight: 4,
    maxHeight: 12,
  },
  typingIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4
  },
  typingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.textSecondary
  },
  typingDotDelay1: {
    marginLeft: 4
  },
  typingDotDelay2: {
    marginLeft: 4
  },
  cursor: {
    color: colors.electricBlue,
    fontWeight: "bold"
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.lg,
    paddingTop: 0,
    paddingBottom: Platform.select({ 
      ios: spacing.lg, 
      default: spacing.lg 
    }),
    paddingHorizontal: spacing.lg,
    marginBottom: 88
  },
  inputContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    transform: [{ translateY: 4 }], // approx 1mm down
    marginRight: -50
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    transform: [{ translateY: 4 }] // approx 1mm down
  },
  chatInput: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    backgroundColor: "transparent",
    color: colors.textPrimary
  },
  voiceButton: {
    marginLeft: spacing.lg + 28,
    backgroundColor: colors.electricGreen,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateY: 4 }, { translateX: 6 }], // approx 1mm down, 2mm right
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  voiceButtonInside: {
    position: "absolute",
    right: 0,
    top: "50%",
    marginTop: -18.1,
    backgroundColor: colors.electricGreen,
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  voiceButtonRecording: {
    backgroundColor: '#FF3B30', // Red color when recording
    opacity: 1
  },
  sendButton: {
    marginLeft: spacing.lg + 28,
    backgroundColor: colors.electricGreen,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateY: 4 }, { translateX: 6 }], // approx 1mm down, 2mm right
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  sendButtonInside: {
    position: "absolute",
    right: 0,
    top: "50%",
    marginTop: -18.1,
    backgroundColor: colors.electricGreen,
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  deleteRecordingButton: {
    marginRight: spacing.sm,
    backgroundColor: colors.surface,
    padding: spacing.sm,
    borderRadius: radius.md,
    transform: [{ translateY: 4 }], // approx 1mm down
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 32,
    minHeight: 32,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4
  },
  voicePlayButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    marginBottom: spacing.xs,
    padding: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: `${colors.electricBlue}20`
  },
  voicePlayButtonText: {
    marginLeft: spacing.xs,
    fontSize: 12,
    fontWeight: "600"
  },
  scrollToBottomButton: {
    position: "absolute",
    bottom: 180, // Positioned higher above the typing field
    right: spacing.lg,
    backgroundColor: colors.electricGreen,
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5,
    zIndex: 1000
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.lg + 100
  },
  segmentRow: {
    flexDirection: "row",
    backgroundColor: isDark ? colors.surface : "#E7F8FF",
    padding: spacing.xs,
    borderRadius: radius.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.electricBlue
  },
  segmentButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "transparent",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2
  },
  segmentActive: {
    backgroundColor: colors.electricGreen,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6
  },
  segmentLabel: {
    color: isDark ? "#FFFFFF" : colors.textSecondary,
    fontWeight: "600",
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.756 }] } : {}) // Position text (0.20mm up from original) on iOS only
  },
  segmentLabelActive: {
    color: isDark ? "#000000" : colors.textPrimary,
    ...(Platform.OS === "ios" ? { transform: [{ translateY: -0.756 }] } : {}) // Position text (0.20mm up from original) on iOS only
  },
  fieldLabel: {
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: "600"
  },
  multilineInput: {
    minHeight: 100,
    textAlignVertical: "top"
  },
  primaryButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.electricBlue,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  primaryButtonLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700",
    fontSize: 16
  },
  buttonDisabled: {
    opacity: 0.6
  },
  resultCard: {
    marginTop: spacing.lg,
    backgroundColor: isDark ? colors.surface : "#F1FBFF",
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: `${colors.electricBlue}50`
  },
  resultText: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20
  },
  imageResultCard: {
    marginTop: spacing.lg,
    backgroundColor: isDark ? colors.surface : colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: 0,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: `${colors.electricBlue}30`
  },
  commandSection: {
    marginBottom: spacing.lg
  },
  whatsappButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#25D366",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    gap: spacing.sm,
    marginTop: spacing.md,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  whatsappButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700"
  },
  commandGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.xs
  },
  commandButton: {
    width: "48%",
    backgroundColor: isDark ? colors.surface : "#E7F8FF",
    borderRadius: radius.md,
    padding: 0,
    borderWidth: 1,
    borderColor: "#E0F4FF",
    minHeight: 90,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
    overflow: "visible"
  },
  commandButtonInner: {
    width: "100%",
    padding: spacing.sm,
    minHeight: 90
  },
  commandButtonActive: {
    backgroundColor: colors.surface,
    borderColor: colors.electricBlue,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.6,
    shadowRadius: 15,
    elevation: 10
  },
  commandButtonIcon: {
    marginBottom: spacing.xs
  },
  commandButtonTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: spacing.xs
  },
  commandButtonDescription: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 14
  },
  playbookPlaceholder: {
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    gap: spacing.sm
  },
  playbookPlaceholderText: {
    color: colors.textSecondary,
    textAlign: "center"
  },
  playbookCard: {
    marginTop: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: `${colors.electricBlue}40`,
    padding: spacing.lg,
    gap: spacing.md
  },
  playbookTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.textPrimary
  },
  playbookSummary: {
    color: colors.textSecondary
  },
  playbookMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs
  },
  playbookHeading: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.4
  },
  playbookStep: {
    flexDirection: "row",
    gap: spacing.sm
  },
  playbookStepBody: {
    flex: 1,
    gap: spacing.xs / 2
  },
  playbookStepTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary
  },
  playbookStepDetail: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18
  },
  playbookMetaGroup: {
    gap: spacing.sm
  },
  playbookChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs
  },
  followUpRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs
  },
  followUpText: {
    flex: 1,
    color: colors.textSecondary
  },
  imageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    marginTop: spacing.sm,
    justifyContent: "center"
  },
  generatedImage: {
    width: Dimensions.get("window").width - (spacing.lg * 4), // Full width minus padding
    height: Dimensions.get("window").width - (spacing.lg * 4), // Square aspect ratio
    maxWidth: 400,
    maxHeight: 400,
    borderRadius: radius.md,
    backgroundColor: "#E7F8FF"
  },
  suggestionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: `${colors.electricBlue}30`
  },
  copyButton: {
    marginTop: spacing.md,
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
  generatedImageWrapper: {
    position: "relative"
  },
  downloadBadge: {
    position: "absolute",
    top: spacing.xs,
    right: spacing.xs,
    backgroundColor: `${colors.textPrimary}AA`,
    borderRadius: radius.sm,
    padding: spacing.xs
  },
  downloadButton: {
    marginTop: spacing.sm,
    alignSelf: "stretch",
    width: "100%",
    backgroundColor: colors.electricGreen,
    paddingVertical: spacing.sm + 4,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 5
  },
  downloadButtonLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontSize: 12,
    fontWeight: "600"
  },
  downloadButtonDisabled: {
    opacity: 0.6
  },
  suggestionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary
  },
  suggestionSummary: {
    marginTop: spacing.xs,
    color: colors.textSecondary
  },
  suggestionMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginTop: spacing.sm
  },
  historyCard: {
    marginTop: spacing.lg,
    backgroundColor: isDark ? colors.surface : colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: `${colors.electricBlue}30`,
    padding: spacing.lg,
    marginBottom: spacing.xl
  },
  historyScroll: {
    height: 320,
    marginTop: spacing.sm
  },
  historyScrollContent: {
    paddingBottom: spacing.xs
  },
  historyItem: {
    borderWidth: 1,
    borderColor: `${colors.border}`,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    backgroundColor: isDark ? `${colors.electricBlue}10` : "#F8FBFF"
  },
  historyItemHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.xs
  },
  historyItemTitle: {
    fontWeight: "700",
    color: colors.textPrimary
  },
  historyItemTimestamp: {
    fontSize: 11,
    color: colors.textSecondary
  },
  historyItemMeta: {
    fontSize: 12,
    color: colors.textSecondary
  },
  historyItemContent: {
    marginTop: spacing.xs,
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 18
  },
  historyImageGrid: {
    flexDirection: "row",
    gap: spacing.xs,
    marginTop: spacing.xs,
    marginBottom: spacing.xs
  },
  historyImageThumbnail: {
    width: 60,
    height: 60,
    borderRadius: radius.sm,
    backgroundColor: colors.border
  },
  metaTag: {
    backgroundColor: isDark ? `${colors.electricBlue}10` : "#E7F8FF",
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs
  },
  metaTagLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textPrimary
  },
  secondaryButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.electricGreen,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.sm,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6
  },
  secondaryButtonLabel: {
    color: isDark ? "#000000" : colors.textPrimary,
    fontWeight: "700",
    fontSize: 16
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
  promptOptionalLabel: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
    marginTop: spacing.sm,
    marginBottom: spacing.xs
  },
  promptBody: {
    marginTop: spacing.sm,
    color: colors.textPrimary,
    lineHeight: 20
  },
  toggleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    justifyContent: "center"
  },
  toggleButton: {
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
  toggleButtonActive: {
    borderColor: colors.electricBlue,
    backgroundColor: `${colors.electricBlue}20`,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4
  },
  toggleLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: "600"
  },
  toggleLabelActive: {
    color: colors.textPrimary
  },
  imageUploadSection: {
    marginTop: spacing.md
  },
  uploadImageButton: {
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
  uploadImageButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textPrimary
  },
  uploadedImageContainer: {
    position: "relative",
    alignItems: "center"
  },
  uploadedImagePreview: {
    width: 200,
    height: 200,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.electricBlue
  },
  removeImageButton: {
    position: "absolute",
    top: -8,
    right: -8,
    backgroundColor: colors.surface,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3
  },
  uploadedImageLabel: {
    marginTop: spacing.sm,
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: "600",
    textAlign: "center"
  },
  tooltipOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center"
  },
  tooltipContainer: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginHorizontal: spacing.xl,
    maxWidth: "80%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    position: "relative"
  },
  tooltipText: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center"
  },
  tooltipCloseButton: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    padding: spacing.xs
  }
});

export default AIScreen;

