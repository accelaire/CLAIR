import { describe, expect, it, vi } from 'vitest';
import { envoyerDiscord, expurger, type MessageDiscord } from './discord';

const WEBHOOK = 'https://discord.com/api/webhooks/1/jeton';
const message: MessageDiscord = { embeds: [{ title: 'Bilan', color: 1 }] };
const attendre = async () => {};
const reponse = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers });
const corps = (f: { mock: { calls: unknown[][] } }) => JSON.parse((f.mock.calls[0]![1] as { body: string }).body);

describe('envoyerDiscord', () => {
  it('garde le fil demandé par l’adresse et attend la réponse de Discord', async () => {
    const f = vi.fn(async () => reponse(204));
    expect(await envoyerDiscord(`${WEBHOOK}?thread_id=42`, message, { fetch: f, attendre })).toBe(true);
    const url = (f.mock.calls as unknown[][])[0]![0] as URL;
    expect(url.searchParams.get('thread_id')).toBe('42');
    expect(url.searchParams.get('wait')).toBe('true');
  });

  it('ne prévient personne hors alerte, même si le texte contient @everyone', async () => {
    const f = vi.fn(async () => reponse(200));
    await envoyerDiscord(WEBHOOK, { ...message, content: 'erreur @everyone' }, { fetch: f, attendre });
    expect(corps(f)).toMatchObject({ allowed_mentions: { parse: [] }, flags: 4096 });
  });

  it('prévient le salon en cas d’alerte', async () => {
    const f = vi.fn(async () => reponse(200));
    await envoyerDiscord(WEBHOOK, { ...message, alerte: true }, { fetch: f, attendre });
    expect(corps(f)).toMatchObject({ content: '@everyone', allowed_mentions: { parse: ['everyone'] } });
    expect(corps(f).flags).toBeUndefined();
  });

  it('réessaie après un 429, une panne ou une coupure, pas après un refus', async () => {
    const f = vi.fn().mockResolvedValueOnce(reponse(429, { 'retry-after': '1' })).mockRejectedValueOnce(new Error('coupé')).mockResolvedValueOnce(reponse(200));
    const pause = vi.fn(attendre);
    expect(await envoyerDiscord(WEBHOOK, message, { fetch: f, attendre: pause })).toBe(true);
    expect(pause.mock.calls).toEqual([[1_000], [4_000]]);

    const refus = vi.fn(async () => reponse(404));
    expect(await envoyerDiscord(WEBHOOK, message, { fetch: refus, attendre })).toBe(false);
    expect(refus).toHaveBeenCalledTimes(1);
  });

  it('rend false sans lever si l’adresse est illisible ou si Discord reste muet', async () => {
    expect(await envoyerDiscord('pas une adresse', message, { attendre })).toBe(false);
    expect(await envoyerDiscord(WEBHOOK, message, { fetch: vi.fn(async () => reponse(503)), attendre })).toBe(false);
  });
});

describe('expurger', () => {
  it.each([
    ['at postgresql://u:mdp@hote:5432/db échoue', 'at postgresql://*** échoue'],
    ['redis://default:mdp@hote:6379', 'redis://***'],
    [`POST ${WEBHOOK} 404`, 'POST [webhook] 404'],
    ['Authorization: Bearer abc.def-1', 'Authorization: Bearer ***'],
    ['https://x.fr/a?api_key=abc123&page=2', 'https://x.fr/a?api_key=***&page=2'],
    ['{"token":"abc"}', '{"token":"***"}'],
  ])('%s', (avant, apres) => expect(expurger(avant)).toBe(apres));

  it('laisse un message ordinaire intact', () => {
    const texte = 'Table sen vide ou absente du dump export_sens';
    expect(expurger(texte)).toBe(texte);
  });
});
