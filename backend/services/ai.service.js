import dotenv from "dotenv";

dotenv.config();

/**
 * AI Service - Centralized AI/ML interaction layer
 */
class AIService {
  constructor() {
    this.apiKey = process.env.GROQ_API_KEY || process.env.GROK_API_KEY;
    this.endpoint = "https://api.groq.com/openai/v1/chat/completions";
    this.model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
    this.requestCount = 0;
    this.cacheEnabled = true;
    this.cache = new Map();
    
    // Log AI status on startup
    if (this.apiKey && !this.apiKey.includes('your-')) {
      console.log('✅ GROQ AI enabled - Real AI verification active');
    } else {
      console.log('⚠️  No AI key - Using mock verification');
    }
  }

  /**
   * Verify a claim using AI.
   *
   * options.evidence         numbered source text to ground the answer (optional)
   * options.allowMockFallback  when true (default, legacy demo flows) an AI failure
   *                          falls back to a canned mock verdict, flagged `mock: true`.
   *                          The paid x402 path passes false so it never sells a mock.
   *
   * The result includes `usage` (token counts) so callers can book the inference cost.
   */
  async verifyClaim(claim, { evidence = '', allowMockFallback = true } = {}) {
    try {
      const useCache = this.cacheEnabled && !evidence;

      // Check cache first
      if (useCache && this.cache.has(claim)) {
        console.log('💾 Cache hit for claim');
        return this.cache.get(claim);
      }

      if (!this.apiKey || this.apiKey.includes('your-')) {
        if (!allowMockFallback) throw new Error('GROQ_API_KEY is not configured');
        return this.mockVerification(claim);
      }

      const evidenceBlock = evidence
        ? `\n\nEvidence (numbered sources, may be incomplete):\n${evidence}\n\nUse the evidence where it is relevant and cite sources like [1]. If it does not settle the claim, rely on well-established knowledge.`
        : '';

      const prompt = `Analyze this claim and respond with either TRUE or FALSE followed by a brief explanation.

Claim: "${claim}"${evidenceBlock}

Format your response exactly like this:
TRUE - [your explanation]
OR
FALSE - [your explanation]`;

      console.log(`🤖 Calling GROQ AI (${this.model}, request #${++this.requestCount})...`);

      const body = {
        model: this.model,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 800,
        temperature: 0.2
      };
      if (/gpt-oss/.test(this.model)) body.reasoning_effort = 'low';

      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`API error: ${response.status} - ${errorText}`);
      }

      const result = await response.json();
      // gpt-oss models sometimes cite as 【3†L1-L4】; normalise to [3]
      const aiResponse = result?.choices?.[0]?.message?.content
        ?.replace(/【(\d+)†[^】]*】/g, '[$1]')
        .trim();

      if (!aiResponse) {
        throw new Error("No content in AI response");
      }

      // Parse response: prefer an explicit leading TRUE/FALSE, else fall back to keyword scan
      const leading = /^\W*(TRUE|FALSE)\b/i.exec(aiResponse);
      const isTrue = aiResponse.toUpperCase().includes('TRUE');
      const isFalse = aiResponse.toUpperCase().includes('FALSE');

      let verdict, confidence;

      if (leading) {
        verdict = leading[1].toUpperCase();
        confidence = this.extractConfidence(aiResponse) || 85;
      } else if (isTrue && !isFalse) {
        verdict = 'TRUE';
        confidence = this.extractConfidence(aiResponse) || 85;
      } else if (isFalse && !isTrue) {
        verdict = 'FALSE';
        confidence = this.extractConfidence(aiResponse) || 85;
      } else {
        verdict = 'UNCERTAIN';
        confidence = 50;
      }

      const verificationResult = {
        verdict,
        confidence,
        reasoning: aiResponse,
        verifier: `GROQ AI (${this.model})`,
        rawResponse: aiResponse,
        timestamp: new Date().toISOString(),
        cached: false,
        usage: {
          model: this.model,
          promptTokens: result?.usage?.prompt_tokens ?? 0,
          completionTokens: result?.usage?.completion_tokens ?? 0
        }
      };

      // Cache result (not when evidence-grounded, so paid calls always run fresh)
      if (useCache) {
        this.cache.set(claim, { ...verificationResult, cached: true, usage: null });
      }

      console.log(`✅ AI Verification: ${verdict} (${confidence}%)`);

      return verificationResult;

    } catch (error) {
      console.error('❌ AI verification failed:', error.message);
      if (!allowMockFallback) throw error;
      console.log('⚠️  Falling back to mock verification');
      return this.mockVerification(claim);
    }
  }

  /**
   * Mock verification for demo/fallback
   */
  mockVerification(claim) {
    const lowerClaim = claim.toLowerCase();
    
    const scenarios = [
      {
        keywords: ['hedera', 'carbon negative'],
        verdict: 'TRUE',
        confidence: 92,
        reasoning: 'Hedera has achieved carbon negativity through renewable energy credits and environmental initiatives.'
      },
      {
        keywords: ['earth', 'billion years'],
        verdict: 'TRUE',
        confidence: 95,
        reasoning: 'Scientific consensus places Earth\'s age at approximately 4.54 billion years.'
      },
      {
        keywords: ['water', 'boil', '100'],
        verdict: 'TRUE',
        confidence: 98,
        reasoning: 'Water boils at 100°C (212°F) at standard atmospheric pressure.'
      },
      {
        keywords: ['ai', 'process', 'faster'],
        verdict: 'TRUE',
        confidence: 88,
        reasoning: 'AI systems can process certain types of information significantly faster than humans.'
      },
      {
        keywords: ['flat earth', 'earth is flat'],
        verdict: 'FALSE',
        confidence: 99,
        reasoning: 'Scientific evidence overwhelmingly proves Earth is spherical.'
      }
    ];

    for (const scenario of scenarios) {
      if (scenario.keywords.some(kw => lowerClaim.includes(kw))) {
        return {
          verdict: scenario.verdict,
          confidence: scenario.confidence,
          reasoning: scenario.reasoning,
          verifier: 'Mock AI (Demo Mode)',
          mock: true,
          rawResponse: `${scenario.verdict} - ${scenario.reasoning}`,
          timestamp: new Date().toISOString(),
          cached: false
        };
      }
    }

    // Default random verdict
    const verdict = Math.random() > 0.5 ? 'TRUE' : 'FALSE';
    const confidence = Math.floor(Math.random() * 30) + 60;

    return {
      verdict,
      confidence,
      reasoning: 'Mock verification - This claim requires expert analysis.',
      verifier: 'Mock AI (Demo Mode)',
      mock: true,
      rawResponse: `${verdict} - Demo verification`,
      timestamp: new Date().toISOString(),
      cached: false
    };
  }

  /**
   * Extract confidence percentage from response
   */
  extractConfidence(response) {
    const match = response.match(/(\d+)%/);
    return match ? parseInt(match[1]) : null;
  }

  /**
   * Clear cache
   */
  clearCache() {
    this.cache.clear();
    console.log('🗑️  AI cache cleared');
  }

  /**
   * Get service stats
   */
  getStats() {
    return {
      requestCount: this.requestCount,
      cacheSize: this.cache.size,
      cacheEnabled: this.cacheEnabled,
      model: this.model
    };
  }
}

// Export singleton instance
export const aiService = new AIService();
