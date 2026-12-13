import { logger } from '../utils/logger.js';
import { errorMessage, httpStatus } from '../utils/errors.js';

const MISTRAL_API_URL = 'https://api.mistral.ai/v1/chat/completions';
const DEFAULT_MODEL = 'mistral-small-latest';
const DEFAULT_TEMPERATURE = 0.3;
const DEFAULT_MAX_TOKENS = 512;
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 2000;

interface MistralClientOptions {
  apiKey?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

/** Les modèles qui raisonnent rendent des morceaux : raisonnement puis texte. */
type MistralContent = string | { type: string; text?: string }[];

interface MistralResponse {
  model?: string;
  choices: { message: { content: MistralContent }; finish_reason?: string }[];
  usage?: { prompt_tokens: number; completion_tokens: number };
}

/**
 * Réponse HTTP 200 sans texte. Un modèle qui raisonne peut épuiser `max_tokens`
 * avant d'écrire sa réponse (`finish_reason` = `length`) : les jetons sont
 * facturés quand même, d'où leur présence ici.
 */
export class ReponseVideMistral extends Error {
  constructor(
    readonly finishReason: string,
    readonly jetonsEntree: number,
    readonly jetonsSortie: number,
  ) {
    super(`Empty response from Mistral (finish_reason=${finishReason}, ${jetonsSortie} jetons de sortie)`);
    this.name = 'ReponseVideMistral';
  }
}

/** Une réponse avec ce qu'elle a coûté, pour `llm_appels`. */
export interface ReponseDetaillee {
  texte: string;
  /** Le modèle qui a répondu (l'alias résolu par l'API, sinon celui demandé) */
  modele: string;
  jetonsEntree: number;
  jetonsSortie: number;
  /** Durée de la requête qui a abouti, sans les attentes entre tentatives */
  latenceMs: number;
}

export interface OptionsAppel {
  maxTokens?: number;
  /** Réponse contrainte à un objet JSON (`response_format`) */
  json?: boolean;
  /** Effort de raisonnement, pour les modèles qui raisonnent */
  reasoningEffort?: 'low' | 'medium' | 'high';
}

export class CLAIRMistralClient {
  private apiKey: string;
  private model: string;
  private temperature: number;
  private maxTokens: number;

  // Token tracking for cost monitoring
  public totalTokensIn = 0;
  public totalTokensOut = 0;

  constructor(options: MistralClientOptions = {}) {
    const apiKey = options.apiKey || process.env.MISTRAL_API_KEY;
    if (!apiKey) {
      throw new Error('MISTRAL_API_KEY is required — set it in environment or pass via options');
    }

    this.apiKey = apiKey;
    this.model = options.model || DEFAULT_MODEL;
    this.temperature = options.temperature ?? DEFAULT_TEMPERATURE;
    this.maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  }

  /**
   * Send a completion request with retry + exponential backoff on 429.
   */
  async complete(system: string, user: string, options?: { maxTokens?: number }): Promise<string> {
    return (await this.completeDetaille(system, user, options)).texte;
  }

  /**
   * Comme `complete`, avec les jetons, le modèle et la latence de l'appel, et
   * les options de réponse JSON et d'effort de raisonnement.
   */
  async completeDetaille(system: string, user: string, options?: OptionsAppel): Promise<ReponseDetaillee> {
    const maxTokens = options?.maxTokens ?? this.maxTokens;
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const debut = Date.now();
        const response = await fetch(MISTRAL_API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: this.model,
            temperature: this.temperature,
            max_tokens: maxTokens,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            ...(options?.json ? { response_format: { type: 'json_object' } } : {}),
            ...(options?.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
          }),
        });

        if (!response.ok) {
          const status = response.status;
          const body = await response.text().catch(() => '');
          const error: Error & { status?: number } = new Error(
            `Mistral API ${status}: ${body.slice(0, 200)}`
          );
          error.status = status;
          throw error;
        }

        const data = (await response.json()) as MistralResponse;

        // Track tokens
        if (data.usage) {
          this.totalTokensIn += data.usage.prompt_tokens;
          this.totalTokensOut += data.usage.completion_tokens;
        }

        const brut = data.choices?.[0]?.message?.content;
        const content = Array.isArray(brut)
          ? brut.filter((m) => m.type === 'text').map((m) => m.text ?? '').join('')
          : brut;
        if (!content) {
          throw new ReponseVideMistral(
            data.choices?.[0]?.finish_reason ?? 'inconnue',
            data.usage?.prompt_tokens ?? 0,
            data.usage?.completion_tokens ?? 0,
          );
        }

        return {
          texte: content.trim(),
          modele: data.model ?? this.model,
          jetonsEntree: data.usage?.prompt_tokens ?? 0,
          jetonsSortie: data.usage?.completion_tokens ?? 0,
          latenceMs: Date.now() - debut,
        };
      } catch (error) {
        lastError = error;

        // Retry on rate limit (429) or server errors (5xx)
        const status = httpStatus(error);
        const isRetryable =
          status === 429 || (status !== undefined && status >= 500 && status < 600);

        if (isRetryable && attempt < MAX_RETRIES) {
          const delay = INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt);
          logger.warn(
            { attempt: attempt + 1, delay, status, error: errorMessage(error) },
            'Mistral API error, retrying...'
          );
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }

        break;
      }
    }

    throw lastError || new Error('Mistral completion failed after retries');
  }
}
