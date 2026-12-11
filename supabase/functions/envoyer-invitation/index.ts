// © 2026 Heart's Angels ASBL & Laurent Noulin — Tous droits réservés.
// Envoie via le compte Gmail app@heartsangels.be.
// Expéditeur visible : app@heartsangels.be (alias).
// Réponses → app@heartsangels.be. Copie cachée vers app@heartsangels.be,
// sauf le code de connexion en deux étapes et le rapport médical,
// qui ne sont envoyés qu’au destinataire.
// Les liens ouvrent https://app.heartsangels.be.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6.9.16'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-ha-mail-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const ADMINS = ['admin', 'president']
const ROLES_ACCES_TOTAL = [
  'president', 'vice_president',
  'resp_informatique', 'resp_informatique_adjoint', 'administrateur_asbl',
]
const ROLES_GERER_APP = [
  'president', 'vice_president',
  'resp_informatique', 'resp_informatique_adjoint',
]
const ROLES_FICHES = ['coord_benevoles', 'coord_benevoles_adjoint']
const URL_APP_PROD = 'https://app.heartsangels.be'

function urlPublique(): string {
  return URL_APP_PROD
}
const ACCENT = '#1BB0CE'
/** Copie cachée / mailbox IT : secret Edge HA_MAIL_CCI ou SMTP_USER. */
const CCI = (Deno.env.get('HA_MAIL_CCI') || Deno.env.get('SMTP_USER') || 'app@heartsangels.be').trim()
const DEPUIS = `Heart's Angels <app@heartsangels.be>`
const REPONSE = 'app@heartsangels.be'

function rolesAsbl(fiche: unknown): string[] {
  const r = (fiche as { roles_asbl?: unknown } | null)?.roles_asbl
  return Array.isArray(r) ? r.map(String) : []
}
function accesTotal(role: string, fiche: unknown) {
  if (ADMINS.includes(role)) return true
  return rolesAsbl(fiche).some((r) => ROLES_ACCES_TOTAL.includes(r))
}
function peutGererFiches(role: string, fiche: unknown) {
  return accesTotal(role, fiche) || rolesAsbl(fiche).some((r) => ROLES_FICHES.includes(r))
}
function peutGererApp(role: string, fiche: unknown) {
  if (!role || role === 'partenaire') return false
  if (ADMINS.includes(role)) return true
  return rolesAsbl(fiche).some((r) => ROLES_GERER_APP.includes(r))
}

function esc(s: string) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function urlInvitation(pub: string, code: string, email: string, partenaire: boolean) {
  const params = new URLSearchParams()
  if (code) params.set('code', code)
  if (email) params.set('email', email)
  const path = partenaire ? '/inscription/partenaire' : '/inscription'
  return `${pub}${path}?${params.toString()}`
}

function urlConnexion(pub: string, partenaire: boolean) {
  return partenaire ? `${pub}/login/partenaire` : `${pub}/login`
}

function estMedical(typeBenevole: string | null, role: string) {
  const t = String(typeBenevole || '')
  return t === 'medical' || t === 'volontaire_medical' || role === 'volontaire_medical'
}

function audienceModeEmploi(partenaire: boolean, typeBenevole: string | null, role: string) {
  if (partenaire) return 'partenaire'
  return estMedical(typeBenevole, role) ? 'volontaire_medical' : 'volontaire_non_medical'
}

function urlGuideLegacy(pub: string, fichier: string) {
  return `${pub}/guides/${encodeURIComponent(fichier)}`
}

function urlGuideStorage(supabaseUrl: string, storagePath: string) {
  const base = String(supabaseUrl || '').replace(/\/$/, '')
  const path = String(storagePath || '').split('/').map(encodeURIComponent).join('/')
  return `${base}/storage/v1/object/public/modes-emploi/${path}`
}

/** Repli si aucun upload IT : anciens PDF sous /guides/. */
function guidesDefaut(audience: string, pub: string): GuideInvitation[] {
  if (audience === 'volontaire_medical') {
    return [{ url: urlGuideLegacy(pub, 'Mode-emploi-volontaire-medical.pdf'), libelle: 'Télécharger le mode d’emploi' }]
  }
  if (audience === 'volontaire_non_medical') {
    return [{ url: urlGuideLegacy(pub, 'Mode-emploi-volontaire-non-medical.pdf'), libelle: 'Télécharger le mode d’emploi' }]
  }
  return []
}

type GuideInvitation = { url: string; libelle: string }

async function chargerGuidesInvitation(
  admin: ReturnType<typeof createClient>,
  audience: string,
  pub: string,
  supabaseUrl: string,
): Promise<GuideInvitation[]> {
  const { data, error } = await admin
    .from('app_modes_emploi')
    .select('fichier,libelle,storage_path,actif,ordre')
    .eq('audience', audience)
    .eq('actif', true)
    .order('ordre')
  if (error || !Array.isArray(data)) return guidesDefaut(audience, pub)
  const rows = data
    .map((r) => {
      const libelle = String(r.libelle || '').trim() || 'Télécharger le mode d’emploi'
      const storagePath = r.storage_path ? String(r.storage_path) : ''
      if (storagePath) return { url: urlGuideStorage(supabaseUrl, storagePath), libelle }
      const fichier = r.fichier ? String(r.fichier) : ''
      if (fichier.toLowerCase().endsWith('.pdf')) return { url: urlGuideLegacy(pub, fichier), libelle }
      return null
    })
    .filter(Boolean) as GuideInvitation[]
  // Si IT a déjà uploadé au moins un doc pour cette audience, ne pas mélanger avec le repli /guides/.
  const aUploads = data.some((r) => r?.storage_path)
  if (rows.length) return rows
  if (aUploads) return []
  return guidesDefaut(audience, pub)
}

function boutonHtml(href: string, label: string) {
  return `<p style="margin:28px 0 8px;text-align:left">
  <a href="${esc(href)}" style="display:inline-block;background:${ACCENT};color:#ffffff;text-decoration:none;padding:13px 22px;border-radius:10px;font-weight:700;font-size:16px;font-family:Georgia,serif">${esc(label)}</a>
</p>`
}

function cadreHtml(inner: string) {
  return `<div style="background:#F4F8F9;padding:24px 12px">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px 24px;border:1px solid #E3EBEC;font-family:Georgia,serif;font-size:16px;line-height:1.55;color:#1a1a1a">
    <p style="margin:0 0 18px;color:${ACCENT};font-weight:700;font-size:15px;letter-spacing:.02em">Heart's Angels</p>
    ${inner}
    <p style="margin:28px 0 0;color:#8AA0A6;font-size:13px">Heart's Angels ASBL</p>
  </div>
</div>`
}

function mailRenouvellementAdhesion(opts: {
  prenom: string | null
  anneeCourante: number
  anneeSuivante: number
  lienFiche: string
}) {
  const prenom = opts.prenom ? ` ${opts.prenom}` : ''
  const sujet = 'Renouvellement de votre adhésion!'
  const texte = `Bonjour${prenom},

Vous recevez ce courriel, car votre adhésion (cotisation membre effectif de l’assemblée générale) arrive à échéance fin ${opts.anneeCourante}. Le temps est venu de renouveler pour ${opts.anneeSuivante}.

Pour compléter le renouvellement, connectez-vous à l’application Heart’s Angels, puis ouvrez « Ma fiche » → Adhésion. Une fois la cotisation réglée, la RH la marquera en ordre pour ${opts.anneeSuivante}.

Lien : ${opts.lienFiche}

Nous vous remercions de votre intérêt.

Cordialement,
L’équipe de Heart’s Angels

Heart’s Angels ASBL
Rue des Awirs 249, 4400 Flémalle
info@heartsangels.be`
  const html = cadreHtml(`
    <p style="margin:0 0 12px">Bonjour${esc(prenom)},</p>
    <p style="margin:0 0 12px">Vous recevez ce courriel, car votre adhésion (cotisation <strong>membre effectif de l’assemblée générale</strong>) arrive à échéance fin <strong>${opts.anneeCourante}</strong>. Le temps est venu de renouveler pour <strong>${opts.anneeSuivante}</strong>.</p>
    <p style="margin:0 0 12px">Pour compléter le renouvellement, connectez-vous à l’application, puis ouvrez <strong>Ma fiche → Adhésion</strong>. Une fois la cotisation réglée, la RH la marquera en ordre pour ${opts.anneeSuivante}.</p>
    ${boutonHtml(opts.lienFiche, 'Ouvrir Ma fiche')}
    <p style="margin:18px 0 0">Nous vous remercions de votre intérêt.</p>
    <p style="margin:12px 0 0">Cordialement,<br>L’équipe de Heart’s Angels</p>
  `)
  return { sujet, texte, html }
}

function cotisationEnOrdre(fiche: unknown, annee: number): boolean {
  const cotis = (fiche as { cotisations?: unknown } | null)?.cotisations
  if (!Array.isArray(cotis)) return false
  return cotis.some((r) => Number((r as { annee?: unknown })?.annee) === annee && !!(r as { en_ordre?: unknown })?.en_ordre)
}

function statutAppartenance(fiche: unknown): string {
  const ap = (fiche as { appartenance?: { statut?: unknown } } | null)?.appartenance
  return String(ap?.statut || '').trim()
}

function blocGuidesTexte(guides: GuideInvitation[]) {
  if (!guides.length) return ''
  const lignes = guides.map((g) => `- ${g.libelle} : ${g.url}`).join('\n')
  return `\n\nModes d’emploi :\n${lignes}`
}

function blocGuidesHtml(guides: GuideInvitation[]) {
  if (!guides.length) return ''
  const boutons = guides
    .map((g) => boutonHtml(g.url, g.libelle.startsWith('Télécharger') ? g.libelle : `Télécharger — ${g.libelle}`))
    .join('')
  return `<p style="margin:20px 0 0">Mode${guides.length > 1 ? 's' : ''} d’emploi :</p>${boutons}`
}

function mailInvitation(opts: {
  prenom: string | null
  lien: string
  partenaire: boolean
  nomInstitution: string | null
  typeBenevole: string | null
  role: string
  pub: string
  guides: GuideInvitation[]
}) {
  const guides = Array.isArray(opts.guides) ? opts.guides : []
  if (opts.partenaire) {
    const inst = opts.nomInstitution ? ` « ${opts.nomInstitution} »` : ''
    const prenom = opts.prenom ? ` ${opts.prenom}` : ''
    const texte = `Bonjour${prenom},

Votre institution${inst} est reconnue comme partenaire de Heart's Angels.

Cliquez sur « Activer l’accès » (valable 7 jours) pour choisir un mot de passe.

Ensuite, connectez-vous avec le nom exact de l’institution, votre e-mail professionnel et ce mot de passe.${blocGuidesTexte(guides)}

Heart's Angels ASBL`
    const html = cadreHtml(`
      <p style="margin:0 0 12px">Bonjour${esc(prenom)},</p>
      <p style="margin:0 0 12px">Votre institution${esc(inst)} est reconnue comme partenaire de Heart's Angels.</p>
      <p style="margin:0">Cliquez ci-dessous (valable 7 jours) pour choisir un mot de passe.</p>
      ${boutonHtml(opts.lien, 'Activer l’accès')}
      <p style="margin:16px 0 0;font-size:14px;color:#5A6F74">Ensuite, connectez-vous avec le nom exact de l’institution, votre e-mail professionnel et ce mot de passe.</p>
      ${blocGuidesHtml(guides)}
    `)
    return { texte, html, sujet: `Heart’s Angels — activez l’accès${opts.nomInstitution ? ` ${opts.nomInstitution}` : ''}` }
  }
  const salut = opts.prenom ? `Bonjour ${opts.prenom}` : 'Bonjour'
  const texte = `${salut},

Pour créer ton compte Heart's Angels, clique sur « Crée ton compte » (valable 7 jours). Il te suffit ensuite de choisir un mot de passe.${blocGuidesTexte(guides)}

Heart's Angels ASBL`
  const html = cadreHtml(`
    <p style="margin:0 0 12px">${esc(salut)},</p>
    <p style="margin:0">Pour créer ton compte Heart's Angels, clique ci-dessous (valable 7 jours). Il te suffit ensuite de choisir un mot de passe.</p>
    ${boutonHtml(opts.lien, 'Crée ton compte')}
    ${blocGuidesHtml(guides)}
  `)
  return { texte, html, sujet: 'Heart’s Angels — crée ton compte' }
}

function mailReset(opts: { prenom: string | null; lien: string }) {
  const salut = opts.prenom ? `Bonjour ${opts.prenom}` : 'Bonjour'
  const texte = `${salut},

Tu as demandé à réinitialiser ton mot de passe Heart's Angels.

Clique sur « Réinitialiser le mot de passe » (valable 1 heure), puis encode deux fois le nouveau mot de passe.

Si tu n’es pas à l’origine de cette demande, ignore ce message.

Heart's Angels ASBL`
  const html = cadreHtml(`
    <p style="margin:0 0 12px">${esc(salut)},</p>
    <p style="margin:0">Tu as demandé à réinitialiser ton mot de passe Heart's Angels. Clique ci-dessous (valable 1 heure), puis encode deux fois le nouveau mot de passe.</p>
    ${boutonHtml(opts.lien, 'Réinitialiser le mot de passe')}
    <p style="margin:16px 0 0;font-size:14px;color:#5A6F74">Si tu n’es pas à l’origine de cette demande, ignore ce message.</p>
  `)
  return { texte, html, sujet: 'Heart’s Angels — réinitialise ton mot de passe' }
}

function mailCode2fa(opts: { prenom: string | null; code: string }) {
  const salut = opts.prenom ? `Bonjour ${opts.prenom}` : 'Bonjour'
  const texte = `${salut},

Ton code de connexion Heart's Angels : ${opts.code}

Il est valable 10 minutes. Si tu n’as pas demandé ce code, ignore ce message.

Heart's Angels ASBL`
  const html = cadreHtml(`
    <p style="margin:0 0 12px">${esc(salut)},</p>
    <p style="margin:0 0 12px">Ton code de connexion :</p>
    <p style="margin:0;font-size:28px;font-weight:700;letter-spacing:.28em;color:${ACCENT}">${esc(opts.code)}</p>
    <p style="margin:16px 0 0;font-size:14px;color:#5A6F74">Il est valable 10 minutes. Si tu n’es pas à l’origine de cette demande, ignore ce message.</p>
  `)
  return { texte, html, sujet: 'Heart’s Angels — code de connexion' }
}

function mailBienvenue(opts: { prenom: string | null; partenaire: boolean; nomInstitution: string | null; pub: string }) {
  const lien = urlConnexion(opts.pub, opts.partenaire)
  if (opts.partenaire) {
    const inst = opts.nomInstitution ? ` « ${opts.nomInstitution} »` : ''
    const prenom = opts.prenom ? ` ${opts.prenom}` : ''
    const texte = `Bonjour${prenom},

L’accès de votre institution${inst} est activé.

Cliquez sur « Accéder à l’application » puis connectez-vous avec le nom de l’institution, votre e-mail et votre mot de passe.

Heart's Angels ASBL`
    const html = cadreHtml(`
      <p style="margin:0 0 12px">Bonjour${esc(prenom)},</p>
      <p style="margin:0">L’accès de votre institution${esc(inst)} est activé. Cliquez ci-dessous pour vous connecter avec le nom de l’institution, votre e-mail et votre mot de passe.</p>
      ${boutonHtml(lien, 'Accéder à l’application')}
    `)
    return { texte, html, sujet: 'Heart’s Angels — votre accès est prêt', lien }
  }
  const salut = opts.prenom ? `Bonjour ${opts.prenom}` : 'Bonjour'
  const texte = `${salut},

Ton compte Heart's Angels est créé.

Clique sur « Accéder à l’application » puis connecte-toi avec ton e-mail et le mot de passe que tu viens de choisir.

Heart's Angels ASBL`
  const html = cadreHtml(`
    <p style="margin:0 0 12px">${esc(salut)},</p>
    <p style="margin:0">Ton compte Heart's Angels est créé. Clique ci-dessous pour t’y connecter avec ton e-mail et le mot de passe que tu viens de choisir.</p>
    ${boutonHtml(lien, 'Accéder à l’application')}
  `)
  return { texte, html, sujet: 'Heart’s Angels — ton compte est prêt', lien }
}

async function smtpAuth(admin: ReturnType<typeof createClient>) {
  let user = (Deno.env.get('SMTP_USER') || CCI).trim()
  const envPass = (Deno.env.get('SMTP_PASS') || '').trim()
  let pass = envPass
  let source: 'env' | 'vault' | 'none' = envPass ? 'env' : 'none'
  if (!pass) {
    const { data: cfg, error: cfgErr } = await admin.rpc('smtp_mail_config')
    if (cfgErr) {
      console.error('smtp_mail_config', cfgErr.message)
    }
    if (cfg?.ok && cfg.pass) {
      user = String(cfg.user || user).trim()
      pass = String(cfg.pass).trim()
      source = 'vault'
    }
  }
  return { user, pass, from: DEPUIS, replyTo: REPONSE, source }
}

function transporteur(smtp: { user: string; pass: string }) {
  return nodemailer.createTransport({
    host: Deno.env.get('SMTP_HOST') || 'smtp.gmail.com',
    port: Number(Deno.env.get('SMTP_PORT') || 465),
    secure: true,
    auth: { user: smtp.user, pass: smtp.pass },
  })
}

async function envoyer(opts: {
  smtp: { user: string; pass: string; from: string; replyTo: string }
  to: string
  sujet: string
  texte: string
  html: string
  bcc?: boolean
  priority?: 'high' | 'normal'
  attachments?: { filename: string; content: Uint8Array; contentType?: string }[]
}) {
  const dest = String(opts.to || '').trim()
  const bcc = opts.bcc === false || dest.toLowerCase() === CCI.toLowerCase() ? undefined : CCI
  const high = opts.priority === 'high'
  await transporteur(opts.smtp).sendMail({
    from: opts.smtp.from,
    replyTo: opts.smtp.replyTo,
    to: dest,
    bcc,
    subject: opts.sujet,
    text: opts.texte,
    html: opts.html,
    priority: high ? 'high' : undefined,
    headers: high
      ? { 'X-Priority': '1', 'X-MSMail-Priority': 'High', Importance: 'high' }
      : undefined,
    attachments: (opts.attachments || []).map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.contentType || 'application/octet-stream',
    })),
  })
}

function mailBugHelpdesk(opts: {
  numero: number
  titre: string
  description: string
  auteurNom: string
  auteurEmail: string
  nPieces: number
  pub: string
}) {
  const ref = `B-${opts.numero}`
  const qui = opts.auteurNom || 'Volontaire'
  const mailQui = opts.auteurEmail ? ` (${opts.auteurEmail})` : ''
  const sujet = `[PRIORITÉ] Bug ${ref} — ${opts.titre}`
  const texte = [
    `Bug ${ref} signalé dans le helpdesk.`,
    `Signalé par : ${qui}${mailQui}`,
    '',
    opts.titre,
    '',
    opts.description,
    '',
    opts.nPieces > 0
      ? `${opts.nPieces} capture${opts.nPieces > 1 ? 's' : ''} en pièce jointe.`
      : 'Aucune capture jointe.',
    '',
    `Ouvrir le helpdesk : ${opts.pub}/app/it/helpdesk`,
  ].join('\n')
  const html = cadreHtml(`
    <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#B42318;letter-spacing:.04em">BUG PRIORITAIRE</p>
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25">${esc(ref)} — ${esc(opts.titre)}</h1>
    <p style="margin:0 0 16px;color:#4A5C61;font-size:15px">
      Signalé par <strong>${esc(qui)}</strong>${opts.auteurEmail ? ` &lt;${esc(opts.auteurEmail)}&gt;` : ''}
    </p>
    <div style="margin:0 0 18px;padding:14px 14px;background:#F7FBFB;border-radius:10px;border:1px solid #E3EBEC;white-space:pre-wrap">${esc(opts.description)}</div>
    <p style="margin:0 0 8px;color:#4A5C61;font-size:14px">
      ${opts.nPieces > 0
        ? `${opts.nPieces} capture${opts.nPieces > 1 ? 's' : ''} en pièce jointe.`
        : 'Aucune capture jointe.'}
    </p>
    ${boutonHtml(`${opts.pub}/app/it/helpdesk`, 'Ouvrir le helpdesk')}
  `)
  return { sujet, texte, html }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(url, serviceKey)
    const body = await req.json().catch(() => ({})) as {
      action?: string
      origine?: unknown
      email?: string
      code?: string
      souhait_id?: string
      ticket_id?: string
      html?: string
      texte?: string
      destinataire_prenom?: string
      destinataire_nom?: string
      sujet?: string
      mode?: string
      pdf_base64?: string
      nom_fichier?: string
      dates?: string
      beneficiaire?: string
      tel_asbl?: string
      tel_garde?: string
      destinataire_nom?: string
      user_id?: string
      annee?: number
      force?: boolean
    }
    const pub = urlPublique()
    const action = String(body?.action || 'invitation').trim()
    const smtp = await smtpAuth(admin)
    if (!smtp.pass) {
      return json({
        error: 'Envoi automatique pas encore branché.',
        detail: 'Mot de passe SMTP absent (secret Edge SMTP_PASS ou Vault ha_smtp_pass).',
      }, 503)
    }

    if (action === 'mot_de_passe_oublie') {
      const email = String(body?.email || '').trim().toLowerCase()
      if (!email || !email.includes('@')) return json({ error: 'Adresse e-mail manquante.' }, 400)
      const { data: prof } = await admin.from('profiles')
        .select('id,email,prenom,role,actif')
        .ilike('email', email)
        .maybeSingle()
      const compteVolontaire = !!prof
        && String(prof.email || '').trim().toLowerCase() === email
        && prof.actif !== false
        && prof.role !== 'partenaire'
      if (compteVolontaire) {
        const { data: authUser } = await admin.auth.admin.getUserById(prof.id)
        if (authUser?.user?.email) {
          const { data: lienGen, error: lienErr } = await admin.auth.admin.generateLink({
            type: 'recovery',
            email: authUser.user.email,
          })
          const hashed = lienGen?.properties?.hashed_token
          if (lienErr || !hashed) {
            const msg = lienErr?.message || 'Lien de réinitialisation impossible.'
            return json({ error: msg }, 500)
          }
          const lien = `${pub}/reinitialiser-mot-de-passe?token=${encodeURIComponent(hashed)}`
          const mail = mailReset({ prenom: prof.prenom, lien })
          await envoyer({ smtp, to: authUser.user.email, sujet: mail.sujet, texte: mail.texte, html: mail.html })
        }
      }
      return json({ ok: true, action: 'mot_de_passe_oublie' })
    }

    // Cron / SQL : rappel à la personne de garde la veille du souhait.
    if (action === 'rappel_garde') {
      const secret = req.headers.get('x-ha-mail-secret') || ''
      const { data: hookOk } = await admin.rpc('ha_mail_hook_ok', { p_secret: secret })
      if (hookOk !== true) return json({ error: 'Hook mail refusé.' }, 401)
      const dest = String(body?.email || '').trim()
      if (!dest.includes('@')) return json({ error: 'Adresse e-mail manquante.' }, 400)
      const qui = String(body?.destinataire_nom || '').trim() || 'Madame, Monsieur'
      const dates = String(body?.dates || '').trim() || 'demain'
      const benef = String(body?.beneficiaire || '').trim() || 'le bénéficiaire'
      const telAsbl = String(body?.tel_asbl || '+32 4 277 36 42').trim()
      const telGarde = String(body?.tel_garde || '').trim()
      const sujet = `Heart’s Angels — vous êtes de garde demain (${dates})`
      const texte = [
        `Bonjour ${qui},`,
        '',
        `Nous vous rappelons gentiment que le souhait concernant ${benef} aura lieu demain (${dates}).`,
        '',
        'Vous êtes désigné(e) comme personne de garde pour cette journée : en cas de souci pendant la réalisation, notre équipe pourra vous joindre.',
        telGarde ? `Numéro de garde enregistré : ${telGarde}` : '',
        '',
        `Le numéro de téléphone de Heart’s Angels ASBL susceptible de vous contacter est le ${telAsbl}.`,
        '',
        'Merci pour votre disponibilité.',
        '',
        'Heart’s Angels ASBL',
        'Rue des Awirs 249, 4400 Flémalle',
        telAsbl,
      ].filter((l) => l !== undefined).join('\n')
      const html = cadreHtml(`
        <p style="margin:0 0 12px">Bonjour ${esc(qui)},</p>
        <p style="margin:0 0 12px">Nous vous rappelons gentiment que le souhait concernant <strong>${esc(benef)}</strong> aura lieu <strong>demain</strong> (${esc(dates)}).</p>
        <p style="margin:0 0 12px">Vous êtes désigné(e) comme <strong>personne de garde</strong> pour cette journée : en cas de souci pendant la réalisation, notre équipe pourra vous joindre${telGarde ? ` au <strong>${esc(telGarde)}</strong>` : ''}.</p>
        <p style="margin:0 0 12px">Le numéro de Heart’s Angels ASBL susceptible de vous contacter est le <strong>${esc(telAsbl)}</strong>.</p>
        <p style="margin:0">Merci pour votre disponibilité.</p>
      `)
      await envoyer({ smtp, to: dest, sujet, texte, html, bcc: false })
      return json({ ok: true, action: 'rappel_garde', email: dest })
    }

    // Cron 1/12 ou RH : renouvellement cotisation AG pour l’année suivante.
    if (action === 'renouvellement_adhesion') {
      const secret = req.headers.get('x-ha-mail-secret') || ''
      const { data: hookOk } = await admin.rpc('ha_mail_hook_ok', { p_secret: secret })
      const viaHook = hookOk === true

      let caller: { id: string } | null = null
      if (!viaHook) {
        const authHeader = req.headers.get('Authorization') || ''
        const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
        if (!jwt || jwt.startsWith('sb_')) return json({ error: 'Non authentifié.' }, 401)
        caller = (await admin.auth.getUser(jwt)).data.user
        if (!caller) {
          const asCaller = createClient(url, anonKey)
          caller = (await asCaller.auth.getUser(jwt)).data.user
        }
        if (!caller) return json({ error: 'Non authentifié.' }, 401)
        const { data: profCaller } = await admin.from('profiles').select('role,fiche,actif').eq('id', caller.id).maybeSingle()
        if (!profCaller || profCaller.actif === false || !peutGererFiches(profCaller.role, profCaller.fiche)) {
          return json({ error: 'Accès refusé.' }, 403)
        }
      }

      const anneeCourante = Number(body?.annee) || new Date().getFullYear()
      const anneeSuivante = anneeCourante + 1
      const force = body?.force === true
      const unSeul = String(body?.user_id || '').trim()
      const lienFiche = `${pub}/app/profil`

      let cibles: { id: string; email: string | null; prenom: string | null; fiche: unknown }[] = []
      if (unSeul) {
        const { data } = await admin.from('profiles')
          .select('id,email,prenom,fiche,actif')
          .eq('id', unSeul)
          .maybeSingle()
        if (data && data.actif !== false) cibles = [data]
      } else {
        const { data } = await admin.from('profiles')
          .select('id,email,prenom,fiche,actif')
          .neq('actif', false)
        cibles = (data || []).filter((p) => {
          if (!cotisationEnOrdre(p.fiche, anneeCourante)) return false
          const st = statutAppartenance(p.fiche)
          return st !== 'suspendu' && st !== 'exclu'
        })
      }

      let envoyes = 0
      let dernierEmail = ''
      for (const p of cibles) {
        const dest = String(p.email || '').trim()
        if (!dest.includes('@')) continue
        if (!force) {
          const { data: deja } = await admin.from('emails_renouvellement_adhesion')
            .select('user_id')
            .eq('user_id', p.id)
            .eq('annee_cible', anneeSuivante)
            .maybeSingle()
          if (deja) continue
        }
        if (!unSeul && !cotisationEnOrdre(p.fiche, anneeCourante)) continue
        const mail = mailRenouvellementAdhesion({
          prenom: p.prenom,
          anneeCourante,
          anneeSuivante,
          lienFiche,
        })
        await envoyer({ smtp, to: dest, sujet: mail.sujet, texte: mail.texte, html: mail.html, bcc: false })
        await admin.from('emails_renouvellement_adhesion').upsert({
          user_id: p.id,
          annee_cible: anneeSuivante,
          email: dest,
          envoye_at: new Date().toISOString(),
        }, { onConflict: 'user_id,annee_cible' })
        envoyes += 1
        dernierEmail = dest
      }
      return json({
        ok: true,
        action: 'renouvellement_adhesion',
        envoyes,
        email: unSeul ? dernierEmail : undefined,
        annee_courante: anneeCourante,
        annee_cible: anneeSuivante,
      })
    }

    const authHeader = req.headers.get('Authorization') || ''
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!jwt || jwt.startsWith('sb_')) return json({ error: 'Non authentifié.' }, 401)
    let user = (await admin.auth.getUser(jwt)).data.user
    if (!user) {
      const asCaller = createClient(url, anonKey)
      user = (await asCaller.auth.getUser(jwt)).data.user
    }
    if (!user) return json({ error: 'Non authentifié.' }, 401)

    // Diagnostic IT : vérifie l’auth Gmail sans envoyer de message.
    if (action === 'ping_smtp') {
      const { data: profPing } = await admin.from('profiles').select('role,fiche,actif').eq('id', user.id).maybeSingle()
      if (!profPing || profPing.actif === false || !peutGererApp(profPing.role, profPing.fiche)) {
        return json({ error: 'Accès refusé.' }, 403)
      }
      try {
        await transporteur(smtp).verify()
        return json({
          ok: true,
          action: 'ping_smtp',
          user: smtp.user,
          from: smtp.from,
          source: smtp.source,
          host: Deno.env.get('SMTP_HOST') || 'smtp.gmail.com',
        })
      } catch (envoi) {
        const msg = envoi instanceof Error ? envoi.message : String(envoi)
        console.error('ping_smtp', smtp.source, smtp.user, msg)
        return json({
          ok: false,
          action: 'ping_smtp',
          user: smtp.user,
          from: smtp.from,
          source: smtp.source,
          error: msg,
        }, 500)
      }
    }

    if (action === 'code_2fa') {
      const { data: prof } = await admin.from('profiles')
        .select('email,prenom,actif')
        .eq('id', user.id)
        .maybeSingle()
      if (!prof || prof.actif === false) return json({ error: 'Accès refusé.' }, 403)
      const dest = String(user.email || '').trim()
      if (!dest) return json({ error: 'Aucune adresse e-mail de connexion.' }, 400)
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0')
      const { data: pose, error: poseErr } = await admin.rpc('poser_code_email_2fa', {
        p_user: user.id,
        p_code: code,
      })
      if (poseErr || !pose?.ok) {
        const msg = pose?.erreur || 'Envoi impossible.'
        return json({ error: msg, attente: pose?.attente ?? null }, poseErr ? 500 : 429)
      }
      const mail = mailCode2fa({ prenom: prof.prenom, code })
      try {
        await envoyer({
          smtp,
          to: dest,
          sujet: mail.sujet,
          texte: mail.texte,
          html: mail.html,
          bcc: false,
        })
      } catch (envoi) {
        await admin.from('mfa_email_codes').delete().eq('user_id', user.id)
        const msg = envoi instanceof Error ? envoi.message : String(envoi)
        return json({ error: msg }, 500)
      }
      return json({ ok: true, action: 'code_2fa' })
    }

    if (action === 'bienvenue') {
      const { data: prof } = await admin.from('profiles').select('email,prenom,nom,role,partenaire_id,actif').eq('id', user.id).maybeSingle()
      if (!prof || prof.actif === false) return json({ error: 'Accès refusé.' }, 403)
      const partenaire = prof.role === 'partenaire'
      let nomInstitution: string | null = null
      if (partenaire && prof.partenaire_id) {
        const { data: org } = await admin.from('partenaires').select('nom').eq('id', prof.partenaire_id).maybeSingle()
        nomInstitution = org?.nom || null
      }
      const mail = mailBienvenue({ prenom: prof.prenom, partenaire, nomInstitution, pub })
      await envoyer({
        smtp,
        to: user.email || prof.email,
        sujet: mail.sujet,
        texte: mail.texte,
        html: mail.html,
      })
      return json({ ok: true, email: user.email || prof.email, action: 'bienvenue' })
    }

    if (action === 'rapport_medical') {
      const souhaitId = String(body?.souhait_id || '').trim()
      const dest = String(body?.email || '').trim()
      const destinatairePrenom = String(body?.destinataire_prenom || '').trim()
      const destinataireNom = String(body?.destinataire_nom || '').trim()
      const htmlBrut = String(body?.html || '')
      const texteBrut = String(body?.texte || '').trim() || 'Rapport médical — Heart’s Angels.'
      if (!souhaitId) return json({ error: 'Souhait manquant.' }, 400)
      if (!dest.includes('@')) return json({ error: 'Adresse e-mail manquante.' }, 400)
      if (!destinatairePrenom || !destinataireNom) {
        return json({ error: 'Indiquez le prénom et le nom du destinataire.' }, 400)
      }
      if (!htmlBrut) return json({ error: 'Message vide.' }, 400)
      const { data: autorise, error: authz } = await admin.rpc('autoriser_envoi_rapport', {
        p_souhait: souhaitId,
        p_user: user.id,
      })
      if (authz || autorise !== true) return json({ error: 'Envoi non autorisé.' }, 403)
      const alerteTxt =
        'DOCUMENT MÉDICAL STRICTEMENT CONFIDENTIEL.\n' +
        'Ce message est exclusivement adressé au(x) destinataire(s) indiqué(s) et peut contenir des informations confidentielles, protégées par le secret professionnel.'
      const piedTxt =
        'ATTENTION : Les informations contenues dans le présent e-mail sont exclusivement adressées au(x) destinataire(s) de ce message et peuvent contenir des informations confidentielles, protégées par un secret professionnel. L’utilisation de ces informations par d’autres personnes que le(s) destinataire(s) est interdite. Si vous n’êtes pas destinataire de ce message, la publication, la reproduction, la diffusion et/ou la distribution de ces informations auprès de tiers n’est pas autorisée. Merci de supprimer immédiatement ce message (y compris toute pièce jointe), de n’en conserver aucune trace, et de reprendre contact sans délai avec Heart’s Angels ASBL en répondant à cet e-mail (app@heartsangels.be).\n\n' +
        'Heart’s Angels ASBL\nRue des Awirs 249\n4400 Flémalle\nBCE : 0537.416.028\napp@heartsangels.be · info@heartsangels.be\n+32 4 277 36 42\nhttps://www.heartsangels.be'
      const alerteHtml =
        '<div style="background:#FCEBEB;border:2px solid #A32D2D;padding:14px 16px;margin:0 0 18px;color:#7A1F1F;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45">' +
        '<strong>DOCUMENT MÉDICAL STRICTEMENT CONFIDENTIEL</strong><br/>' +
        'Ce message est exclusivement adressé au(x) destinataire(s) indiqué(s) et peut contenir des informations confidentielles, protégées par le secret professionnel.' +
        '</div>'
      const piedHtml =
        '<div style="margin-top:28px;padding-top:16px;border-top:1px solid #ccc;color:#555;font-family:Arial,Helvetica,sans-serif;font-size:11.5px;line-height:1.45">' +
        '<p style="margin:0 0 10px"><strong>ATTENTION :</strong> Les informations contenues dans le présent e-mail sont exclusivement adressées au(x) destinataire(s) de ce message et peuvent contenir des informations confidentielles, protégées par un secret professionnel. L’utilisation de ces informations par d’autres personnes que le(s) destinataire(s) est interdite. Si vous n’êtes pas destinataire de ce message, la publication, la reproduction, la diffusion et/ou la distribution de ces informations auprès de tiers n’est pas autorisée. Merci de supprimer immédiatement ce message (y compris toute pièce jointe), de n’en conserver aucune trace, et de reprendre contact sans délai avec Heart’s Angels ASBL en répondant à cet e-mail (<a href="mailto:app@heartsangels.be">app@heartsangels.be</a>).</p>' +
        '<p style="margin:0;font-weight:700;color:#222">Heart’s Angels ASBL</p>' +
        '<p style="margin:2px 0 0">Rue des Awirs 249<br/>4400 Flémalle<br/>BCE : 0537.416.028<br/>' +
        '<a href="mailto:app@heartsangels.be">app@heartsangels.be</a> · <a href="mailto:info@heartsangels.be">info@heartsangels.be</a><br/>' +
        '+32 4 277 36 42<br/>' +
        '<a href="https://www.heartsangels.be">https://www.heartsangels.be</a></p></div>'
      // Toujours injecter dans <body> — jamais avant <!doctype>, sinon Gmail casse le HTML.
      const html = (() => {
        let out = htmlBrut
        if (!out.includes('DOCUMENT MÉDICAL STRICTEMENT CONFIDENTIEL')) {
          const bodyOpen = out.match(/<body[^>]*>/i)
          if (bodyOpen && bodyOpen.index != null) {
            const i = bodyOpen.index + bodyOpen[0].length
            out = out.slice(0, i) + alerteHtml + out.slice(i)
          } else {
            out = `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body>${alerteHtml}${out}</body></html>`
          }
        }
        if (!out.includes('ATTENTION : Les informations contenues dans le présent e-mail')) {
          if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, `${piedHtml}</body>`)
          else out = `${out}${piedHtml}`
        }
        return out
      })()
      const texte = (() => {
        let t = texteBrut.includes('DOCUMENT MÉDICAL STRICTEMENT CONFIDENTIEL')
          ? texteBrut
          : `${alerteTxt}\n\n${texteBrut}`
        if (!t.includes('ATTENTION : Les informations contenues dans le présent e-mail')) {
          t = `${t}\n\n${piedTxt}`
        }
        return t
      })()
      const { data: souch } = await admin
        .from('souhaits')
        .select('beneficiaire_prenom, beneficiaire_nom, date_souhaitee, date_fin')
        .eq('id', souhaitId)
        .maybeSingle()
      const nomBenef = [souch?.beneficiaire_prenom, souch?.beneficiaire_nom].filter(Boolean).join(' ').trim()
        || 'Bénéficiaire'
      const rawDate = String(souch?.date_souhaitee || souch?.date_fin || '').slice(0, 10)
      let dateLib = 'date non précisée'
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        const [y, mo, d] = rawDate.split('-').map(Number)
        dateLib = new Date(Date.UTC(y, mo - 1, d, 12)).toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels' })
      }
      const sujetClient = String(body?.sujet || '').trim()
      const sujet = sujetClient
        || `${nomBenef} : Rapport médical du souhait en date du ${dateLib}`
      const attachments: { filename: string; content: Uint8Array; contentType?: string }[] = []
      const piecesBrutes = Array.isArray(body?.pieces) ? body.pieces : []
      for (const pe of piecesBrutes.slice(0, 4)) {
        const nomFichier = String(pe?.nom_fichier || 'piece.pdf').replace(/[^\w.\- ()àâäéèêëïîôùûüç]+/gi, '_')
        const b64 = String(pe?.pdf_base64 || '').replace(/^data:application\/pdf;base64,/, '')
        if (!b64) continue
        try {
          const bin = atob(b64)
          const pdfBytes = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) pdfBytes[i] = bin.charCodeAt(i)
          if (pdfBytes.byteLength < 100 || pdfBytes.byteLength > 8_000_000) continue
          attachments.push({
            filename: nomFichier.endsWith('.pdf') ? nomFichier : `${nomFichier}.pdf`,
            content: pdfBytes,
            contentType: 'application/pdf',
          })
        } catch {
          /* ignore pièce invalide */
        }
      }
      if (!attachments.length) {
        return json({ error: 'Le rapport PDF est obligatoire en pièce jointe.' }, 400)
      }
      await envoyer({ smtp, to: dest, sujet, texte, html, bcc: false, attachments })
      const { error: traceErr } = await admin.from('envois_rapport_medical').insert({
        souhait_id: souhaitId,
        expediteur_id: user.id,
        email: dest,
        destinataire_prenom: destinatairePrenom,
        destinataire_nom: destinataireNom,
      })
      if (traceErr) return json({ error: 'Le message est parti, la trace n’a pas pu être enregistrée.' }, 500)

      // Alerte staff (sans le rapport) : notifications + e-mails coord. médicale / informatique
      const { data: expProf } = await admin
        .from('profiles')
        .select('prenom, nom, email')
        .eq('id', user.id)
        .maybeSingle()
      const expNom = [expProf?.prenom, expProf?.nom].filter(Boolean).join(' ').trim() || 'Un compte'
      const destNom = [destinatairePrenom, destinataireNom].filter(Boolean).join(' ').trim()
      const souhaitLabel = `${nomBenef} (${dateLib})`
      const lienDossier = `${urlPublique()}/app/souhaits/${souhaitId}`
      try {
        await admin.rpc('notifier_rapport_medical_envoye', {
          p_souhait: souhaitId,
          p_expediteur: user.id,
          p_destinataire_prenom: destinatairePrenom,
          p_destinataire_nom: destinataireNom,
          p_destinataire_email: dest,
        })
      } catch (notifErr) {
        console.error('notifier_rapport_medical_envoye', notifErr)
      }

      // E-mails d’alerte : toujours vers coord. médicale + informatique (y compris l’expéditeur s’il est IT/coord).
      const { data: staffMailRows, error: staffMailErr } = await admin.rpc('emails_alerte_rapport_medical')
      if (staffMailErr) console.error('emails_alerte_rapport_medical', staffMailErr.message)
      const staffMails = new Set<string>()
      for (const row of staffMailRows || []) {
        const em = String((row as { email?: string })?.email || '').trim().toLowerCase()
        if (!em.includes('@')) continue
        // Ne pas renvoyer l’alerte à la même adresse que le destinataire du rapport (évite doublon gmail test).
        if (em === dest.toLowerCase()) continue
        staffMails.add(em)
      }
      const sujetStaff = `Alerte : rapport médical envoyé — ${souhaitLabel}`
      const texteStaff =
        `Notification Heart’s Angels — envoi d’un rapport médical\n\n` +
        `Expéditeur : ${expNom}\n` +
        `Destinataire : ${destNom} <${dest}>\n` +
        `Souhait : ${souhaitLabel}\n` +
        `Dossier : ${lienDossier}\n\n` +
        `Ce message ne contient pas le rapport médical.`
      const htmlStaff =
        `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;padding:16px">` +
        `<p><strong>Notification Heart’s Angels — envoi d’un rapport médical</strong></p>` +
        `<p>Expéditeur : ${expNom.replace(/</g, '&lt;')}</p>` +
        `<p>Destinataire : ${destNom.replace(/</g, '&lt;')} &lt;${dest.replace(/</g, '&lt;')}&gt;</p>` +
        `<p>Souhait : ${souhaitLabel.replace(/</g, '&lt;')}</p>` +
        `<p>Dossier : <a href="${lienDossier}">${lienDossier}</a></p>` +
        `<p style="margin-top:14px;color:#555">Ce message ne contient pas le rapport médical.</p>` +
        `</body></html>`
      let alertesOk = 0
      for (const em of staffMails) {
        try {
          await envoyer({
            smtp,
            to: em,
            sujet: sujetStaff,
            texte: texteStaff,
            html: htmlStaff,
            bcc: false,
          })
          alertesOk += 1
        } catch (mailErr) {
          console.error('alerte_staff_mail', em, mailErr instanceof Error ? mailErr.message : mailErr)
        }
      }

      return json({
        ok: true,
        action: 'rapport_medical',
        pieces: attachments.length,
        alertes_staff: alertesOk,
      })
    }

    // Rapport logistique fin de mission → coords logistique / transport.
    if (action === 'rapport_logistique') {
      const souhaitId = String(body?.souhait_id || '').trim()
      const dest = String(body?.email || '').trim()
      const destinatairePrenom = String(body?.destinataire_prenom || '').trim()
      const destinataireNom = String(body?.destinataire_nom || '').trim()
      const htmlBrut = String(body?.html || '')
      const texteBrut = String(body?.texte || '').trim() || 'Rapport logistique — Heart’s Angels.'
      if (!souhaitId) return json({ error: 'Souhait manquant.' }, 400)
      if (!dest.includes('@')) return json({ error: 'Adresse e-mail manquante.' }, 400)
      if (!destinatairePrenom || !destinataireNom) {
        return json({ error: 'Indiquez le prénom et le nom du destinataire.' }, 400)
      }
      if (!htmlBrut) return json({ error: 'Message vide.' }, 400)
      const { data: autorise, error: authz } = await admin.rpc('autoriser_envoi_rapport_logistique', {
        p_souhait: souhaitId,
        p_user: user.id,
      })
      if (authz || autorise !== true) return json({ error: 'Envoi non autorisé.' }, 403)

      const { data: souch } = await admin
        .from('souhaits')
        .select('beneficiaire_prenom, beneficiaire_nom, date_souhaitee, date_fin')
        .eq('id', souhaitId)
        .maybeSingle()
      const nomBenef = [souch?.beneficiaire_prenom, souch?.beneficiaire_nom].filter(Boolean).join(' ').trim()
        || 'Bénéficiaire'
      const rawDate = String(souch?.date_souhaitee || souch?.date_fin || '').slice(0, 10)
      let dateLib = 'date non précisée'
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        const [y, mo, d] = rawDate.split('-').map(Number)
        dateLib = new Date(Date.UTC(y, mo - 1, d, 12)).toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels' })
      }
      const sujetClient = String(body?.sujet || '').trim()
      const sujet = sujetClient || `Rapport logistique — ${nomBenef} (${dateLib})`

      const attachments: { filename: string; content: Uint8Array; contentType?: string }[] = []
      const piecesBrutes = Array.isArray(body?.pieces) ? body.pieces : []
      for (const pe of piecesBrutes.slice(0, 4)) {
        const nomFichier = String(pe?.nom_fichier || 'rapport-logistique.pdf').replace(/[^\w.\- ()àâäéèêëïîôùûüç]+/gi, '_')
        const pdfB64 = String(pe?.pdf_base64 || '').replace(/^data:application\/pdf;base64,/, '')
        if (!pdfB64) continue
        try {
          const bin = atob(pdfB64)
          const bytes = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
          if (bytes.byteLength < 100 || bytes.byteLength > 8_000_000) continue
          attachments.push({
            filename: nomFichier.endsWith('.pdf') ? nomFichier : `${nomFichier}.pdf`,
            content: bytes,
            contentType: 'application/pdf',
          })
        } catch {
          /* ignore pièce invalide */
        }
      }
      if (!attachments.length) {
        return json({ error: 'Le rapport PDF est obligatoire en pièce jointe.' }, 400)
      }

      await envoyer({
        smtp,
        to: dest,
        sujet,
        texte: texteBrut,
        html: htmlBrut,
        bcc: false,
        attachments,
      })

      const { error: traceErr } = await admin.from('envois_rapport_logistique').insert({
        souhait_id: souhaitId,
        expediteur_id: user.id,
        email: dest,
        destinataire_prenom: destinatairePrenom,
        destinataire_nom: destinataireNom,
      })
      if (traceErr) {
        console.error('envois_rapport_logistique', traceErr.message)
        // Le mail est parti : ne pas échouer l’appel pour la trace seule.
      }

      return json({
        ok: true,
        action: 'rapport_logistique',
        pieces: attachments.length,
      })
    }

    // Consentement / droit à l’image — PDF en pièce jointe (souvent sans signature).
    if (action === 'document_rencontre') {
      const souhaitId = String(body?.souhait_id || '').trim()
      const dest = String(body?.email || '').trim()
      const destinatairePrenom = String(body?.destinataire_prenom || '').trim()
      const destinataireNom = String(body?.destinataire_nom || '').trim()
      const mode = String(body?.mode || 'consentement').trim()
      const nomFichier = String(body?.nom_fichier || 'document.pdf').replace(/[^\w.\- ()àâäéèêëïîôùûüç]+/gi, '_')
      const b64 = String(body?.pdf_base64 || '').replace(/^data:application\/pdf;base64,/, '')
      if (!souhaitId) return json({ error: 'Souhait manquant.' }, 400)
      if (!dest.includes('@')) return json({ error: 'Adresse e-mail manquante.' }, 400)
      if (!b64) return json({ error: 'PDF manquant.' }, 400)
      const { data: profDoc } = await admin.from('profiles').select('role,fiche,actif').eq('id', user.id).maybeSingle()
      if (!profDoc || profDoc.actif === false || profDoc.role === 'partenaire') {
        return json({ error: 'Envoi non autorisé.' }, 403)
      }
      const { data: souchDoc } = await admin
        .from('souhaits')
        .select('id, beneficiaire_prenom, beneficiaire_nom')
        .eq('id', souhaitId)
        .maybeSingle()
      if (!souchDoc) return json({ error: 'Souhait introuvable.' }, 404)
      let pdfBytes: Uint8Array
      try {
        const bin = atob(b64)
        pdfBytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) pdfBytes[i] = bin.charCodeAt(i)
      } catch {
        return json({ error: 'PDF invalide.' }, 400)
      }
      if (pdfBytes.byteLength < 100 || pdfBytes.byteLength > 8_000_000) {
        return json({ error: 'Taille de PDF invalide.' }, 400)
      }
      const nomBenef = [souchDoc.beneficiaire_prenom, souchDoc.beneficiaire_nom].filter(Boolean).join(' ').trim()
        || 'Bénéficiaire'
      const libelle = mode === 'photos' ? 'autorisation du droit à l’image' : 'consentement libre et éclairé'
      const sujet = String(body?.sujet || '').trim()
        || `${nomBenef} — ${libelle} (à signer)`
      const qui = [destinatairePrenom, destinataireNom].filter(Boolean).join(' ')
      const piedTxt =
        'ATTENTION : Les informations contenues dans le présent e-mail sont exclusivement adressées au(x) destinataire(s) de ce message et peuvent contenir des informations confidentielles, protégées par un secret professionnel. L’utilisation de ces informations par d’autres personnes que le(s) destinataire(s) est interdite. Si vous n’êtes pas destinataire de ce message, la publication, la reproduction, la diffusion et/ou la distribution de ces informations auprès de tiers n’est pas autorisée. Merci de supprimer immédiatement ce message (y compris toute pièce jointe), de n’en conserver aucune trace, et de reprendre contact sans délai avec Heart’s Angels ASBL en répondant à cet e-mail (app@heartsangels.be).\n\n' +
        'Heart’s Angels ASBL\nRue des Awirs 249\n4400 Flémalle\nBCE : 0537.416.028\napp@heartsangels.be · info@heartsangels.be\n+32 4 277 36 42\nhttps://www.heartsangels.be'
      const piedHtml =
        '<div style="margin-top:28px;padding-top:16px;border-top:1px solid #ccc;color:#555;font-family:Arial,Helvetica,sans-serif;font-size:11.5px;line-height:1.45">' +
        '<p style="margin:0 0 10px"><strong>ATTENTION :</strong> Les informations contenues dans le présent e-mail sont exclusivement adressées au(x) destinataire(s) de ce message et peuvent contenir des informations confidentielles, protégées par un secret professionnel. L’utilisation de ces informations par d’autres personnes que le(s) destinataire(s) est interdite. Si vous n’êtes pas destinataire de ce message, la publication, la reproduction, la diffusion et/ou la distribution de ces informations auprès de tiers n’est pas autorisée. Merci de supprimer immédiatement ce message (y compris toute pièce jointe), de n’en conserver aucune trace, et de reprendre contact sans délai avec Heart’s Angels ASBL en répondant à cet e-mail (<a href="mailto:app@heartsangels.be">app@heartsangels.be</a>).</p>' +
        '<p style="margin:0;font-weight:700;color:#222">Heart’s Angels ASBL</p>' +
        '<p style="margin:2px 0 0">Rue des Awirs 249<br/>4400 Flémalle<br/>BCE : 0537.416.028<br/>' +
        '<a href="mailto:app@heartsangels.be">app@heartsangels.be</a> · <a href="mailto:info@heartsangels.be">info@heartsangels.be</a><br/>' +
        '+32 4 277 36 42<br/>' +
        '<a href="https://www.heartsangels.be">https://www.heartsangels.be</a></p></div>'
      const texte =
        `Bonjour${qui ? ` ${qui}` : ''},\n\n` +
        `Veuillez trouver ci-joint le document « ${libelle} » pour ${nomBenef}, ` +
        `prérempli. Vous pouvez le signer manuscritement puis nous le renvoyer.\n\n` +
        piedTxt
      const html =
        `<p>Bonjour${qui ? ` ${esc(qui)}` : ''},</p>` +
        `<p>Veuillez trouver ci-joint le document <strong>${esc(libelle)}</strong> pour ` +
        `<strong>${esc(nomBenef)}</strong>, prérempli. Vous pouvez le signer manuscritement ` +
        `puis nous le renvoyer (ou le déposer ensuite dans l’application).</p>` +
        piedHtml
      await envoyer({
        smtp,
        to: dest,
        sujet,
        texte,
        html,
        bcc: false,
        attachments: [{
          filename: nomFichier.endsWith('.pdf') ? nomFichier : `${nomFichier}.pdf`,
          content: pdfBytes,
          contentType: 'application/pdf',
        }],
      })
      return json({ ok: true, action: 'document_rencontre' })
    }

    // Bug helpdesk → mail prioritaire à Laurent, avec captures en PJ.
    if (action === 'helpdesk_bug') {
      const ticketId = String(body?.ticket_id || '').trim()
      if (!ticketId) return json({ error: 'Ticket manquant.' }, 400)
      const { data: detail, error: detErr } = await admin.rpc('helpdesk_bug_pour_mail', {
        p_ticket: ticketId,
        p_user: user.id,
      })
      if (detErr || !detail?.ok) {
        return json({ error: detail?.error || detErr?.message || 'Ticket inaccessible.' }, 403)
      }
      const pieces = Array.isArray(detail.pieces) ? detail.pieces : []
      const attachments: { filename: string; content: Uint8Array; contentType?: string }[] = []
      for (let i = 0; i < pieces.length; i++) {
        const pe = pieces[i] as { path?: string; nom?: string; mime?: string }
        const path = String(pe?.path || '').trim()
        if (!path) continue
        const { data: blob, error: dlErr } = await admin.storage.from('helpdesk-captures').download(path)
        if (dlErr || !blob) {
          console.error('helpdesk_bug download', path, dlErr?.message)
          continue
        }
        const buf = new Uint8Array(await blob.arrayBuffer())
        const base = String(pe?.nom || `capture-${i + 1}.jpg`).replace(/[^\w.\- ()àâäéèêëïîôùûüç]+/gi, '_')
        attachments.push({
          filename: base || `capture-${i + 1}.jpg`,
          content: buf,
          contentType: String(pe?.mime || 'image/jpeg'),
        })
      }
      const mail = mailBugHelpdesk({
        numero: Number(detail.numero) || 0,
        titre: String(detail.titre || ''),
        description: String(detail.description || ''),
        auteurNom: String(detail.auteur_nom || ''),
        auteurEmail: String(detail.auteur_email || user.email || ''),
        nPieces: attachments.length,
        pub,
      })
      await envoyer({
        smtp,
        to: CCI,
        sujet: mail.sujet,
        texte: mail.texte,
        html: mail.html,
        bcc: false,
        priority: 'high',
        attachments,
      })
      return json({ ok: true, action: 'helpdesk_bug', pieces: attachments.length })
    }

    const { data: prof } = await admin.from('profiles').select('role,fiche,actif').eq('id', user.id).maybeSingle()
    if (!prof || prof.actif === false) return json({ error: 'Accès refusé.' }, 403)

    const code = String(body?.code || '').trim()
    if (!code) return json({ error: 'Code d’invitation manquant.' }, 400)

    const { data: inv } = await admin.from('invitations').select('*').eq('code', code).maybeSingle()
    if (!inv) return json({ error: 'Invitation introuvable.' }, 404)
    if (inv.utilise) return json({ error: 'Cette invitation a déjà été utilisée.' }, 400)
    if (inv.expire_le && new Date(inv.expire_le) < new Date()) return json({ error: 'Cette invitation est expirée.' }, 400)

    const partenaire = !!inv.partenaire_id
    if (partenaire) {
      if (!peutGererApp(prof.role, prof.fiche)) return json({ error: 'Accès refusé.' }, 403)
    } else if (!peutGererFiches(prof.role, prof.fiche)) {
      return json({ error: 'Accès refusé.' }, 403)
    }

    let nomInstitution: string | null = null
    if (partenaire && inv.partenaire_id) {
      const { data: org } = await admin.from('partenaires').select('nom').eq('id', inv.partenaire_id).maybeSingle()
      nomInstitution = org?.nom || null
    }

    const lien = urlInvitation(pub, inv.code, inv.email, partenaire)
    const audience = audienceModeEmploi(partenaire, inv.type_benevole, inv.role)
    const guides = await chargerGuidesInvitation(admin, audience, pub, url)
    const mail = mailInvitation({
      prenom: inv.prenom,
      lien,
      partenaire,
      nomInstitution,
      typeBenevole: inv.type_benevole,
      role: inv.role,
      pub,
      guides,
    })

    await envoyer({ smtp, to: inv.email, sujet: mail.sujet, texte: mail.texte, html: mail.html })

    await admin.from('invitations').update({
      envoyee_le: new Date().toISOString(),
      envoyee_par: user.id,
    }).eq('code', code)

    return json({ ok: true, email: inv.email, action: 'invitation' })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return json({ error: msg }, 500)
  }
})
