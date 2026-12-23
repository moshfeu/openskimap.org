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
    const query = new URLSearchParams({ description });
    const response = await fetch(
      `${this.baseUrl}/api/auth/tokens/generate?${query}`,
      { method: "POST" },
    );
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

  // The name of the token's user, or null when the token is not claimed or no
  // longer works. Throws when the server cannot say.
  async getUserName(token: PanoramaxToken): Promise<string | null> {
    const response = await fetch(`${this.baseUrl}/api/users/me`, {
      headers: { Authorization: `Bearer ${token.secret}` },
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) {
      throw new Error(`Panoramax did not answer (${response.status}).`);
    }
    return ((await response.json()) as { name: string }).name;
  }

  async revokeToken(token: PanoramaxToken): Promise<void> {
    const response = await fetch(
      `${this.baseUrl}/api/users/me/tokens/${token.id}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token.secret}` },
      },
    );
    if (!response.ok) {
      throw new Error(`Panoramax kept the token (${response.status}).`);
    }
  }
}
