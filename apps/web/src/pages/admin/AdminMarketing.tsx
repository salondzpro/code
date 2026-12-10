/**
 * Administration — MARKETING (23 nov. 2026, demande du propriétaire : « tout ce dont tu as besoin
 * pour lancer le marketing sur les réseaux »). Une page, quatre blocs :
 *   1. Inscriptions par réseau et par campagne (`?src=` + `c=`, compteurs `acq_stats`) ;
 *   2. Liens de campagne à copier (un par réseau, clientes et pros) ;
 *   3. Textes à lire pour les vidéos UGC (`marketingScripts.ts`) et conseils de tournage ;
 *   4. Envoi des vidéos du propriétaire (seau privé `marketing`, 50 Mo par fichier) pour le montage.
 */
import { t } from '@/i18n';
import { useRef, useState } from 'react';
import { Copy, Film, Upload } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMe, useApi, type LigneAcquisitionPro } from '@salondz/api-client';
import { METIERS_CAMPAGNE, METIER_CAMPAGNE_NOM, RESEAUX_PRO, STORAGE_BUCKETS, lienCampagnePro, type MetierCampagne } from '@salondz/constants';
import { Screen } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { I, PageHead, Segmented, Skeleton } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { CONSEILS_TOURNAGE, SCRIPTS } from './marketingScripts';

const RESEAUX = ['instagram', 'tiktok', 'snapchat', 'facebook', 'whatsapp'] as const;

function copier(texte: string, fait: (v: string) => void, cle: string) {
  void navigator.clipboard
    .writeText(texte)
    .then(() => {
      fait(cle);
      window.setTimeout(() => fait(''), 1500);
    })
    .catch(() => undefined);
}

export function AdminMarketing() {
  const { api } = useApi();
  const qc = useQueryClient();
  const owner = useAdminMe().data?.level === 'owner';
  const stats = useQuery({ queryKey: ['admin', 'acq'], queryFn: () => api.admin.marketingStats() });
  const videos = useQuery({ queryKey: ['admin', 'rushes'], queryFn: () => api.admin.marketingVideos(), enabled: owner });
  const [cible, setCible] = useState<'clientes' | 'pros'>('clientes');
  const [copie, setCopie] = useState('');
  const [envoi, setEnvoi] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const fichier = useRef<HTMLInputElement>(null);

  const envoyer = useMutation({
    mutationFn: async (files: File[]) => {
      for (const f of files) {
        if (f.size > 50 * 1024 * 1024) throw new Error(`« ${f.name} » dépasse 50 Mo : coupe-la en plusieurs prises.`);
        setEnvoi(`Envoi de « ${f.name} »…`);
        const { path, token } = await api.admin.marketingUploadUrl(f.name);
        const up = await supabase.storage.from(STORAGE_BUCKETS.marketing).uploadToSignedUrl(path, token, f, { contentType: f.type || 'video/mp4' });
        if (up.error) throw up.error;
      }
    },
    onSuccess: () => {
      setEnvoi('Vidéos envoyées.');
      void qc.invalidateQueries({ queryKey: ['admin', 'rushes'] });
    },
    onError: (e) => {
      setEnvoi(null);
      setErreur(e instanceof Error ? e.message : 'Envoi impossible.');
    },
  });

  const lignes = Object.entries(stats.data?.stats ?? {})
    .map(([k, v]) => ({ src: k.split('|')[0]!, c: k.split('|')[1] || '—', ...v }))
    .sort((a, b) => b.client + b.pro - (a.client + a.pro));
  const scripts = SCRIPTS.filter((s) => (cible === 'pros' ? s.cible === 'pros' : s.cible !== 'pros'));
  // ADRESSE OFFICIELLE UNIQUE des campagnes : salondz.com DIRECT (10 déc. 2026, demande du propriétaire —
  // « les réseaux sociaux redirigent vers salondz.com ») ; l'entrée propose pro puis client.
  const base = 'https://salondz.com/?source=';

  return (
    <Screen gap={18} width="page">
      <PageHead title="Marketing" />

      {/* 0. Acquisition des PROS (9 déc. 2026) : du clic au salon publié, par réseau et par métier. */}
      <AcquisitionPros owner={owner} />

      {/* 1. Résultats */}
      <section className="mk-bloc">
        <h2>Inscriptions par réseau</h2>
        {stats.isPending && <Skeleton className="h-[5rem] w-full" />}
        {stats.isError && <ErrorMessage error={stats.error} retry={() => void stats.refetch()} />}
        {stats.data && lignes.length === 0 && <p className="p">Aucune inscription venue d’un lien de campagne pour l’instant.</p>}
        {lignes.length > 0 && (
          <div className="mk-table">
            <div className="mk-tr mk-th">
              <span>Réseau</span>
              <span>Campagne</span>
              <span>Clients</span>
              <span>Pros</span>
            </div>
            {lignes.map((l) => (
              <div key={`${l.src}|${l.c}`} className="mk-tr">
                <span>{l.src}</span>
                <span>{l.c}</span>
                <b>{l.client}</b>
                <b>{l.pro}</b>
              </div>
            ))}
          </div>
        )}
      </section>

      <Segmented
        label="Public"
        value={cible}
        onChange={setCible}
        options={[
          { value: 'clientes', label: 'Clients' },
          { value: 'pros', label: 'Professionnels' },
        ]}
      />

      {/* 2. Liens */}
      {cible === 'pros' && <LiensPros copie={copie} setCopie={setCopie} />}
      <section className="mk-bloc" hidden={cible === 'pros'}>
        <h2>Liens à mettre en bio et dans les publicités</h2>
        <div className="lst">
          {RESEAUX.map((r) => {
            const lien = `${base}${r}`;
            return (
              <button key={r} type="button" className="lst-r w-full text-start" onClick={() => copier(lien, setCopie, lien)}>
                <span className="lst-t min-w-0 flex-1">
                  {r[0]!.toUpperCase() + r.slice(1)}
                  <small dir="ltr" className="block truncate">{lien}</small>
                </span>
                <span className="mk-copie">{copie === lien ? t('Copié') : <I icon={Copy} size={16} />}</span>
              </button>
            );
          })}
        </div>
        <p className="mk-note">Ajoute <code>&amp;c=nom-de-campagne</code> pour suivre une vidéo précise (ex. <code>&amp;c=aid</code>).</p>
      </section>

      {/* 3. Textes à lire */}
      <section className="mk-bloc">
        <h2>Textes à lire</h2>
        <div className="mk-scripts">
          {scripts.map((s) => {
            const texte = s.plans.filter((p) => p.dire).map((p) => p.dire).join('\n');
            return (
              <article key={s.id} className="mk-script">
                <div className="mk-script-hd">
                  <b>{s.titre}</b>
                  <span>{s.duree}</span>
                </div>
                <p className="mk-accroche">
                  <b>Accroche :</b> {s.accroche}
                </p>
                <ol>
                  {s.plans.map((p, i) => (
                    <li key={i} className={`mk-plan p${p.plan}`}>
                      <span className="mk-plan-l">{p.plan === 'A' ? t('Toi') : p.plan === 'B' ? t('Écran') : t('Fin')}</span>
                      <span className="min-w-0">
                        {p.dire && <b dir="auto">« {p.dire} »</b>}
                        {p.montrer && <span className="mk-montrer">{p.montrer}</span>}
                        {p.sousTitre && <small>Sous-titre : {p.sousTitre}</small>}
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="mk-actions">
                  <button type="button" className="btn g sm" onClick={() => copier(texte, setCopie, s.id)}>
                    <I icon={Copy} size={16} /> {copie === s.id ? t('Copié') : t('Copier le texte à lire')}
                  </button>
                  <button type="button" className="btn g sm" onClick={() => copier(`${s.legende}\n${s.lien}`, setCopie, `${s.id}-l`)}>
                    <I icon={Copy} size={16} /> {copie === `${s.id}-l` ? t('Copié') : t('Copier la légende')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <details className="mk-conseils">
          <summary>Conseils de tournage</summary>
          <ul>
            {CONSEILS_TOURNAGE.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </details>
      </section>

      {/* 4. Vidéos */}
      {owner && (
        <section className="mk-bloc">
          <h2>Tes vidéos (pour le montage)</h2>
          <input
            ref={fichier}
            type="file"
            accept="video/*,audio/*,image/*"
            multiple
            hidden
            onChange={(e) => {
              setErreur(null);
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              if (files.length) envoyer.mutate(files);
            }}
          />
          <button type="button" className="btn" disabled={envoyer.isPending} onClick={() => fichier.current?.click()}>
            <I icon={Upload} size={18} /> {envoyer.isPending ? t('Envoi…') : t('Envoyer des vidéos')}
          </button>
          {envoi && <p className="mk-note">{envoi}</p>}
          {erreur && <p className="text-[0.929rem] text-danger">{erreur}</p>}
          {videos.data && videos.data.items.length > 0 && (
            <div className="lst">
              {videos.data.items.map((v) => (
                <button
                  key={v.name}
                  type="button"
                  className="lst-r w-full text-start"
                  onClick={() => void api.admin.marketingVideoUrl(v.name).then((r) => window.open(r.url, '_blank', 'noopener'))}
                >
                  <I icon={Film} size={18} />
                  <span className="lst-t min-w-0 flex-1">
                    <span className="block truncate">{v.name}</span>
                    <small>{(v.size / 1024 / 1024).toFixed(1)} Mo</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </Screen>
  );
}

const RESEAU_NOM: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', snapchat: 'Snapchat', whatsapp: 'WhatsApp', youtube: 'YouTube', qr: 'QR code', flyer: 'Affiche', direct: 'Direct', autre: 'Autre' };
const pctDe = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)} %` : '—');
const eur = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`);
const delai = (m: number | null) => (m === null ? '—' : m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} j`);

/**
 * ACQUISITION DES PROS (9 déc. 2026, demande du propriétaire) : une carte par campagne (réseau × métier),
 * l'abandon à chaque étape, puis inscriptions, salons créés, salons PUBLIÉS (l'indicateur qui compte), délai
 * médian clic → publication et coûts d'après la dépense saisie ici (euros, telle que facturée par la régie).
 */
function AcquisitionPros({ owner }: { owner: boolean }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const [jours, setJours] = useState(30);
  const q = useQuery({ queryKey: ['admin', 'acq-pros', jours], queryFn: () => api.admin.marketingAcquisition(jours) });
  const depense = useMutation({
    mutationFn: ({ cle, eur: v }: { cle: string; eur: number | null }) => api.admin.setAdSpend(cle, v),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'acq-pros'] }),
  });
  const lignes = q.data?.lignes ?? [];
  const tot = lignes.reduce(
    (a, l) => ({ dep: a.dep + (l.depenseEur ?? 0), ins: a.ins + l.inscriptions, sal: a.sal + l.salons, pub: a.pub + l.publies }),
    { dep: 0, ins: 0, sal: 0, pub: 0 },
  );
  return (
    <section className="mk-bloc">
      <h2>Acquisition des professionnels</h2>
      <Segmented
        label="Période"
        value={String(jours)}
        onChange={(v) => setJours(Number(v))}
        options={[
          { value: '7', label: '7 jours' },
          { value: '30', label: '30 jours' },
          { value: '90', label: '90 jours' },
        ]}
      />
      {q.isPending && <Skeleton className="h-[6rem] w-full" />}
      {q.isError && <ErrorMessage error={q.error} retry={() => void q.refetch()} />}
      {q.data && (
        <div className="mk-acq-tot">
          <span>Dépense <b>{eur(tot.dep)}</b></span>
          <span>Inscrits <b>{tot.ins}</b> · {eur(tot.ins ? tot.dep / tot.ins : null)}</span>
          <span>Salons <b>{tot.sal}</b> · {eur(tot.sal ? tot.dep / tot.sal : null)}</span>
          <span>Publiés <b>{tot.pub}</b> · {eur(tot.pub ? tot.dep / tot.pub : null)}</span>
        </div>
      )}
      {q.data && !lignes.length && <p className="p">Aucune campagne mesurée sur la période.</p>}
      <div className="mk-acq">
        {lignes.map((l) => (
          <CarteCampagne key={l.cle} l={l} owner={owner} enregistrer={(v) => depense.mutate({ cle: l.cle, eur: v })} />
        ))}
      </div>
      {!!q.data?.metiers?.length && (
        <>
          <h2>Métier choisi → salon en ligne</h2>
          <div className="mk-table">
            <div className="mk-tr mk-th">
              <span>Métier</span>
              <span>Choisi</span>
              <span>En ligne</span>
              <span>Abandon</span>
            </div>
            {q.data.metiers.map((m) => (
              <div key={m.metier} className="mk-tr">
                <span>{m.metierNom}</span>
                <b>{m.choisis}</b>
                <b>{m.publies}</b>
                <span>{m.choisis ? `${Math.round((1 - m.publies / m.choisis) * 100)} %` : '—'}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="mk-note">Visiteurs, « Rejoindre » et formulaire : appareils venus d’un lien de campagne. Inscrits, salons et publiés : comptes qui portent cette provenance (premier clic, 30 jours). Un téléchargement n’est jamais compté comme un pro.</p>
    </section>
  );
}

function CarteCampagne({ l, owner, enregistrer }: { l: LigneAcquisitionPro; owner: boolean; enregistrer: (v: number | null) => void }) {
  const [saisie, setSaisie] = useState(l.depenseEur === null ? '' : String(l.depenseEur));
  const etapes: [string, number, number][] = [
    ['Visiteurs', l.visiteurs, 0],
    ['Rejoindre', l.rejoindre, l.visiteurs],
    ['Formulaire', l.formulaire, l.rejoindre],
    ['Inscrits', l.inscriptions, l.formulaire],
    ['Salons', l.salons, l.inscriptions],
    ['Publiés', l.publies, l.salons],
  ];
  return (
    <div className="mk-acq-c">
      <div className="mk-acq-h">
        <b>{RESEAU_NOM[l.src] ?? l.src}</b>
        <span>{l.metierNom ?? 'Sans métier'}</span>
        {l.c && <small dir="ltr">{l.c}</small>}
      </div>
      <div className="mk-acq-f">
        {etapes.map(([nom, n, avant]) => (
          <div key={nom}>
            <b>{n}</b>
            <span>{nom}</span>
            {avant > 0 && <small>{pctDe(n, avant)}</small>}
          </div>
        ))}
      </div>
      <div className="mk-acq-k">
        <span>€ / inscrit <b>{eur(l.coutInscription)}</b></span>
        <span>€ / salon <b>{eur(l.coutSalon)}</b></span>
        <span>€ / publié <b>{eur(l.coutPublie)}</b></span>
        <span>Clic → publié <b>{delai(l.delaiMedianMin)}</b></span>
      </div>
      {owner && (
        <label className="mk-acq-d">
          <span>Dépense (€)</span>
          <input
            inputMode="decimal"
            value={saisie}
            placeholder="0"
            onChange={(e) => setSaisie(e.target.value.replace(/[^0-9.,]/g, ''))}
            onBlur={() => {
              const v = saisie.trim() === '' ? null : Number(saisie.replace(',', '.'));
              if (v === l.depenseEur || (v !== null && Number.isNaN(v))) return;
              enregistrer(v);
            }}
          />
        </label>
      )}
    </div>
  );
}

/** Liens officiels des campagnes pros : réseau × métier (convention `lienCampagnePro`). */
function LiensPros({ copie, setCopie }: { copie: string; setCopie: (v: string) => void }) {
  const [metier, setMetier] = useState<MetierCampagne>('onglerie');
  return (
    <section className="mk-bloc">
      <h2>Liens des campagnes pros</h2>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Métier ciblé">
        {METIERS_CAMPAGNE.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={metier === m} className={`chip${metier === m ? ' chip-active' : ''}`} onClick={() => setMetier(m)}>
            {METIER_CAMPAGNE_NOM[m]}
          </button>
        ))}
      </div>
      <div className="lst">
        {RESEAUX_PRO.map((r) => {
          const lien = lienCampagnePro(r, metier);
          return (
            <button key={r} type="button" className="lst-r w-full text-start" onClick={() => copier(lien, setCopie, lien)}>
              <span className="lst-t min-w-0 flex-1">
                {RESEAU_NOM[r]}
                <small dir="ltr" className="block truncate">{lien}</small>
              </span>
              <span className="mk-copie">{copie === lien ? t('Copié') : <I icon={Copy} size={16} />}</span>
            </button>
          );
        })}
      </div>
      <p className="mk-note">Une vidéo différente ? Ajoute une variante : <code>&amp;c={metier}-v2</code>. TikTok : emplacement « TikTok » seul, jamais Pangle.</p>
    </section>
  );
}
