export async function prepareSignupConsent(timestamp: string): Promise<boolean> {
  try {
    const response = await fetch('/api/privacy/signup-consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ timestamp }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
