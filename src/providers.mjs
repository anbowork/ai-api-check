export const PROVIDER_CATEGORIES = ["foundation", "inference", "multimodal", "cloud", "dev"];

export const PROVIDERS = [
  {
    id: "anthropic",
    name: "Anthropic",
    url: "https://api.anthropic.com/v1/messages",
    category: "foundation",
    isDefault: true,
    aliases: ["claude", "claude-code"]
  },
  {
    id: "openai",
    name: "OpenAI",
    url: "https://api.openai.com/v1/models",
    category: "foundation",
    isDefault: true,
    aliases: ["chatgpt", "gpt", "codex"]
  },
  {
    id: "gemini",
    name: "Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/models",
    category: "foundation",
    isDefault: true,
    aliases: ["google", "google-ai", "gemini-cli"]
  },
  {
    id: "xai",
    name: "xAI (Grok)",
    url: "https://api.x.ai/v1/models",
    category: "foundation",
    isDefault: true,
    aliases: ["grok", "twitter", "x"]
  },
  {
    id: "meta",
    name: "Meta AI (Muse)",
    url: "https://api.meta.ai/v1/models",
    category: "foundation",
    isDefault: true,
    aliases: ["muse", "meta-muse", "muse-spark", "muse-wonder", "meta-ai", "fb", "facebook", "llama"]
  },
  {
    id: "mistral",
    name: "Mistral",
    url: "https://api.mistral.ai/v1/models",
    category: "foundation",
    isDefault: false,
    aliases: ["mistralai"]
  },
  {
    id: "cohere",
    name: "Cohere",
    url: "https://api.cohere.com/v2/models",
    category: "foundation",
    isDefault: false,
    aliases: ["command"]
  },
  {
    id: "perplexity",
    name: "Perplexity",
    url: "https://api.perplexity.ai/chat/completions",
    category: "foundation",
    isDefault: false,
    aliases: ["pplx"]
  },
  {
    id: "ai21",
    name: "AI21 Labs",
    url: "https://api.ai21.com/studio/v1/chat/completions",
    category: "foundation",
    isDefault: false,
    aliases: ["jamba"]
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    url: "https://api.deepseek.com/v1/models",
    category: "foundation",
    isDefault: false,
    aliases: []
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    url: "https://openrouter.ai/api/v1/models",
    category: "inference",
    isDefault: false,
    aliases: ["or"]
  },
  {
    id: "groq",
    name: "Groq",
    url: "https://api.groq.com/openai/v1/models",
    category: "inference",
    isDefault: false,
    aliases: []
  },
  {
    id: "together",
    name: "Together AI",
    url: "https://api.together.xyz/v1/models",
    category: "inference",
    isDefault: false,
    aliases: ["togetherai", "together-ai"]
  },
  {
    id: "fireworks",
    name: "Fireworks",
    url: "https://api.fireworks.ai/inference/v1/models",
    category: "inference",
    isDefault: false,
    aliases: ["fireworks-ai"]
  },
  {
    id: "cerebras",
    name: "Cerebras",
    url: "https://api.cerebras.ai/v1/models",
    category: "inference",
    isDefault: false,
    aliases: []
  },
  {
    id: "sambanova",
    name: "SambaNova",
    url: "https://api.sambanova.ai/v1/models",
    category: "inference",
    isDefault: false,
    aliases: ["sambanova-ai"]
  },
  {
    id: "deepinfra",
    name: "DeepInfra",
    url: "https://api.deepinfra.com/v1/openai/models",
    category: "inference",
    isDefault: false,
    aliases: []
  },
  {
    id: "voyage",
    name: "Voyage AI",
    url: "https://api.voyageai.com/v1/embeddings",
    category: "inference",
    isDefault: false,
    aliases: ["voyageai"]
  },
  {
    id: "huggingface",
    name: "HuggingFace",
    url: "https://router.huggingface.co/v1/models",
    category: "inference",
    isDefault: false,
    aliases: ["hf", "hugging-face"]
  },
  {
    id: "github-models",
    name: "GitHub Models",
    url: "https://models.github.ai/catalog/models",
    category: "inference",
    isDefault: false,
    aliases: ["gh-models", "copilot-models"]
  },
  {
    id: "poe",
    name: "Poe",
    url: "https://api.poe.com/v1/models",
    category: "inference",
    isDefault: false,
    aliases: ["quora"]
  },
  {
    id: "replicate",
    name: "Replicate",
    url: "https://api.replicate.com/v1/models",
    category: "multimodal",
    isDefault: false,
    aliases: []
  },
  {
    id: "fal",
    name: "fal.ai",
    url: "https://api.fal.ai/v1/models",
    category: "multimodal",
    isDefault: false,
    aliases: ["fal-ai"]
  },
  {
    id: "bfl",
    name: "Black Forest Labs",
    url: "https://api.bfl.ai/v1/get_result",
    category: "multimodal",
    isDefault: false,
    aliases: ["flux", "black-forest-labs"]
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs",
    url: "https://api.elevenlabs.io/v1/voices",
    category: "multimodal",
    isDefault: false,
    aliases: ["11labs"]
  },
  {
    id: "deepgram",
    name: "Deepgram",
    url: "https://api.deepgram.com/v1/projects",
    category: "multimodal",
    isDefault: false,
    aliases: []
  },
  {
    id: "stability",
    name: "Stability AI",
    url: "https://api.stability.ai/v1/engines/list",
    category: "multimodal",
    isDefault: false,
    aliases: ["sd", "stable-diffusion", "stability-ai"]
  },
  {
    id: "runway",
    name: "Runway",
    url: "https://api.dev.runwayml.com/v1/tasks",
    category: "multimodal",
    isDefault: false,
    aliases: ["runwayml"]
  },
  {
    id: "luma",
    name: "Luma AI",
    url: "https://api.lumalabs.ai/dream-machine/v1/generations",
    category: "multimodal",
    isDefault: false,
    aliases: ["lumalabs", "dream-machine"]
  },
  {
    id: "bedrock",
    name: "AWS Bedrock",
    url: "https://bedrock-runtime.us-east-1.amazonaws.com/",
    category: "cloud",
    isDefault: false,
    aliases: ["aws", "amazon", "aws-bedrock"]
  },
  {
    id: "vertex",
    name: "Google Vertex AI",
    url: "https://us-central1-aiplatform.googleapis.com/",
    category: "cloud",
    isDefault: false,
    aliases: ["gcp", "vertex-ai"]
  },
  {
    id: "cloudflare-ai",
    name: "Cloudflare AI",
    url: "https://api.cloudflare.com/client/v4/user/tokens/verify",
    category: "cloud",
    isDefault: false,
    aliases: ["cloudflare", "cf", "workers-ai"]
  },
  {
    id: "cursor",
    name: "Cursor",
    url: "https://api2.cursor.sh/",
    category: "dev",
    isDefault: false,
    aliases: []
  },
  {
    id: "copilot",
    name: "GitHub Copilot",
    url: "https://api.githubcopilot.com/_ping",
    category: "dev",
    isDefault: false,
    aliases: ["github-copilot"]
  },
  {
    id: "windsurf",
    name: "Windsurf",
    url: "https://server.codeium.com/",
    category: "dev",
    isDefault: false,
    aliases: ["codeium"]
  },
  {
    id: "github",
    name: "GitHub",
    url: "https://api.github.com/zen",
    category: "dev",
    isDefault: false,
    aliases: ["gh"]
  }
];

export const DEFAULT_TARGETS = PROVIDERS.filter((provider) => provider.isDefault);

export const EXTENDED_TARGETS = [...PROVIDERS];

const CATEGORY_SET = new Set(PROVIDER_CATEGORIES);

const PROVIDER_LOOKUP = new Map();
for (const provider of PROVIDERS) {
  PROVIDER_LOOKUP.set(provider.id.toLowerCase(), provider);
  PROVIDER_LOOKUP.set(provider.name.toLowerCase(), provider);
  for (const alias of provider.aliases) {
    PROVIDER_LOOKUP.set(alias.toLowerCase(), provider);
  }
}

/**
 * Resolve comma-separated provider IDs, aliases, categories, or "all"/"default" into unique provider entries.
 */
export function resolveProviderTargets(specs) {
  const inputs = Array.isArray(specs) ? specs : [specs];
  const resolved = [];
  const seenIds = new Set();

  const addProvider = (provider) => {
    if (!seenIds.has(provider.id)) {
      seenIds.add(provider.id);
      resolved.push(provider);
    }
  };

  for (const spec of inputs) {
    if (typeof spec !== "string") continue;
    const rawTokens = spec.split(",");
    for (const raw of rawTokens) {
      const rawToken = raw.trim();
      if (!rawToken) continue;
      const token = rawToken.toLowerCase();

      if (token === "all") {
        for (const p of PROVIDERS) addProvider(p);
      } else if (token === "default" || token === "core") {
        for (const p of DEFAULT_TARGETS) addProvider(p);
      } else if (CATEGORY_SET.has(token)) {
        for (const p of PROVIDERS) {
          if (p.category === token) addProvider(p);
        }
      } else if (PROVIDER_LOOKUP.has(token)) {
        addProvider(PROVIDER_LOOKUP.get(token));
      } else {
        const err = new Error(
          `Unknown provider: "${rawToken}". Run --list-providers to see available IDs, aliases, and categories.`
        );
        err.code = "UNKNOWN_PROVIDER";
        throw err;
      }
    }
  }

  return resolved;
}
