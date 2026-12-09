function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(base64url: string): ArrayBuffer {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function checkPlatformBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    return false;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerBiometricCredential(userLabel: string): Promise<{ credentialId: string } | { error: string }> {
  if (typeof window === 'undefined' || !navigator.credentials || !window.PublicKeyCredential) {
    return { error: 'unsupported' };
  }
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);
    crypto.getRandomValues(userId);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: challenge.buffer,
        rp: {
          name: 'Sóng Bluetooth Mesh',
        },
        user: {
          id: userId.buffer,
          name: userLabel || 'song-local-node',
          displayName: userLabel || 'Sóng User',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { error: 'cancelled' };
    }

    return { credentialId: toBase64Url(credential.rawId) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'failed' };
  }
}

export async function verifyBiometricCredential(credentialId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.credentials || !window.PublicKeyCredential) {
    return false;
  }
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: challenge.buffer,
        allowCredentials: [
          {
            type: 'public-key',
            id: fromBase64Url(credentialId),
          },
        ],
        userVerification: 'required',
        timeout: 45000,
      },
    });
    return assertion !== null;
  } catch {
    return false;
  }
}
