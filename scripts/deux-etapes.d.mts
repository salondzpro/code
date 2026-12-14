/** Types de `deux-etapes.mjs` (utilisé aussi par les tests e2e de l'API). */
export function codeTotp(secret: string, t?: number): string;
export function sessionAal2(token: string): Promise<string>;
