import { PANORAMAX_URL } from "../../Config";

export interface PanoramaxToken {
  id: string;
  // Sent with every request that needs a signed-in user
  secret: string;
  // The user opens this once, signs in and accepts the terms. After that, the
  // token belongs to them.
  claimUrl: string;
}

// Panoramax has no app registration. An app asks for a token, the user claims
// it by signing in on the Panoramax server, and the app uses it from then on.
export class PanoramaxAuth {
  constructor(private readonly baseUrl: string = PANORAMAX_URL) {}

  async createToken(description: string): Promise<PanoramaxToken> {
    const response = await fetch(`${this.baseUrl}/api/auth/tokens/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description }),
    });
    if (!response.ok) {
      throw new Error(`Panoramax did not give a token (${response.status}).`);
    }
    const body = (await response.json()) as {
      id: string;
      jwt_token: string;
    };
    return {
      id: body.id,
      secret: body.jwt_token,
      claimUrl: `${this.baseUrl}/api/auth/tokens/${body.id}/claim`,
    };
  }

  // True when the token is claimed and still works
  async isSignedIn(token: PanoramaxToken): Promise<boolean> {
    const response = await fetch(`${this.baseUrl}/api/users/me`, {
      headers: { Authorization: `Bearer ${token.secret}` },
    });
    return response.ok;
  }
}
