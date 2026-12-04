/**
 * Démo indépendante « Mes souhaits » pour soirée de présentation.
 * Aucun compte, aucune écriture en base — progression en localStorage.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import QrImg from '@/modules/stock/QrImg'
import { Btn, Card, Pill } from '@/components/ui'

const CLE_STOCK = 'ha-demo-mes-souhaits-v1'

const SOUHAIT = {
  id: 'demo-camille',
  prenom: 'Camille',
  description: 'Souhait fictif de formation — promenade et moment de calme. Aucune donnée réelle.',
  dates: 'Aujourd’hui · démo soirée',
  lieu: 'Liège (démo)',
  vehicule: 'Ambulance démo HA-01',
  role: 'Ambulancier',
}

const ETAPES = [
  {
    id: 'base',
    titre: 'À la base',
    sous: 'Préparer le départ',
    checks: [
      'Vérifier le véhicule et le matériel de base',
      'Prendre connaissance du souhait (récapitulatif)',
      'Confirmer l’équipage de démo',
    ],
  },
  {
    id: 'route_pec',
    titre: 'En route vers la prise en charge',
    sous: 'Navigation et sécurité',
    checks: [
      'Indiquer le départ sur la fiche',
      'Suivre l’itinéraire (démo)',
      'Rester joignable',
    ],
  },
  {
    id: 'pec',
    titre: 'Prise en charge',
    sous: 'Accueil de Camille',
    checks: [
      'Se présenter et expliquer le déroulé',
      'Installer confortablement la bénéficiaire',
      'Noter l’heure de prise en charge',
    ],
  },
  {
    id: 'activite',
    titre: 'Pendant le souhait',
    sous: 'Accompagnement',
    checks: [
      'Veiller au confort et à la sécurité',
      'Adapter le rythme si besoin',
      'Rester attentif aux signes de fatigue',
    ],
  },
  {
    id: 'retour',
    titre: 'Retour et fin de mission',
    sous: 'Clôturer le terrain',
    checks: [
      'Ramener Camille en sécurité',
      'Ranger le matériel',
      'Clôturer la mission de formation',
    ],
  },
]

function lireEtat() {
  try {
    const raw = localStorage.getItem(CLE_STOCK)
    if (!raw) return { demarre: false, etape: 0, checks: {}, termine: false }
    return JSON.parse(raw)
  } catch {
    return { demarre: false, etape: 0, checks: {}, termine: false }
  }
}

function ecrireEtat(etat) {
  localStorage.setItem(CLE_STOCK, JSON.stringify(etat))
}

function urlDemo() {
  if (typeof window === 'undefined') return '/demo/mes-souhaits'
  return `${window.location.origin}/demo/mes-souhaits`
}

export default function DemoMesSouhaits() {
  const nav = useNavigate()
  const { vue } = useParams()
  const [etat, setEtat] = useState(lireEtat)
  const lien = useMemo(() => urlDemo(), [])

  useEffect(() => { ecrireEtat(etat) }, [etat])

  function maj(patch) {
    setEtat(s => ({ ...s, ...patch }))
  }

  function recommencer() {
    const vide = { demarre: false, etape: 0, checks: {}, termine: false }
    setEtat(vide)
    ecrireEtat(vide)
    nav('/demo/mes-souhaits')
  }

  if (vue === 'affiche') return <AfficheQr lien={lien} />

  if (vue === 'mission') {
    return (
      <MissionDemo
        etat={etat}
        onChecks={checks => maj({ checks })}
        onEtape={etape => maj({ etape })}
        onTermine={() => maj({ termine: true, etape: ETAPES.length - 1 })}
        onRetour={() => nav('/demo/mes-souhaits/liste')}
        onRecommencer={recommencer}
      />
    )
  }

  if (vue === 'liste') {
    return (
      <Shell>
        <Bandeau />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h1 style={{ margin: 0, fontSize: '1.35rem', color: 'var(--heading)' }}>Mes souhaits</h1>
          <Pill color="#C26A12" bg="#FFF4E8">Démo</Pill>
        </div>
        <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Comme dans l’app : vos missions à réaliser. Ici, un seul souhait de formation fictif.
        </p>
        <Card
          clickable
          onClick={() => nav('/demo/mes-souhaits/mission')}
          style={{ padding: '16px' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text)' }}>{SOUHAIT.prenom}</div>
              <div style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 4, lineHeight: 1.4 }}>{SOUHAIT.description}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>
                {SOUHAIT.dates} · {SOUHAIT.lieu} · {SOUHAIT.vehicule} · {SOUHAIT.role}
              </div>
            </div>
            <Pill color={etat.termine ? '#3B6D11' : '#1BB0CE'} bg={etat.termine ? '#EAF3DE' : '#E6F7FA'}>
              {etat.termine ? 'Terminé' : etat.etape > 0 ? 'En cours' : 'Prêt'}
            </Pill>
          </div>
        </Card>
        <div style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn kind="soft" onClick={() => nav('/demo/mes-souhaits')}>← Accueil démo</Btn>
          <Btn kind="soft" onClick={recommencer}>Réinitialiser</Btn>
        </div>
      </Shell>
    )
  }

  // Accueil / QR (défaut)
  return (
    <Shell>
      <Bandeau />
      <Card style={{ marginBottom: 14 }}>
        <h1 style={{ margin: '0 0 8px', fontSize: '1.45rem', color: 'var(--heading)' }}>
          Démo — Mes souhaits
        </h1>
        <p style={{ margin: '0 0 12px', fontSize: 14.5, lineHeight: 1.55, color: 'var(--text)' }}>
          Parcours indépendant pour la soirée de présentation. Pas de compte, pas d’accès à l’application réelle :
          vous explorez le module « Mes souhaits » avec un souhait fictif (Camille).
        </p>
        <Pill color="#185FA5" bg="#E6F1FB">Mode démo · données fictives</Pill>
      </Card>
      <Card style={{ marginBottom: 14, textAlign: 'center' }}>
        <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Scanner pour démarrer</div>
        <QrImg value={lien} size={200} label="Mes souhaits — démo" />
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 8, wordBreak: 'break-all' }}>{lien}</div>
        <div style={{ marginTop: 12 }}>
          <Link to="/demo/mes-souhaits/affiche" style={{ fontSize: 13, fontWeight: 650, color: 'var(--accent)' }}>
            Affiche QR plein écran (impression)
          </Link>
        </div>
      </Card>
      <Btn
        onClick={() => { maj({ demarre: true, etape: 0, checks: {}, termine: false }); nav('/demo/mes-souhaits/liste') }}
        style={{ width: '100%', marginBottom: 10 }}
      >
        Commencer la prise en main
      </Btn>
      {etat.demarre && (
        <Btn kind="soft" onClick={() => nav('/demo/mes-souhaits/liste')} style={{ width: '100%', marginBottom: 10 }}>
          Reprendre ma démo
        </Btn>
      )}
      {etat.termine && (
        <Btn kind="soft" onClick={recommencer} style={{ width: '100%' }}>Recommencer depuis zéro</Btn>
      )}
    </Shell>
  )
}

function MissionDemo({ etat, onChecks, onEtape, onTermine, onRetour, onRecommencer }) {
  const i = Math.min(etat.etape || 0, ETAPES.length - 1)
  const etape = ETAPES[i]
  const checks = etat.checks?.[etape.id] || {}
  const tousOk = etape.checks.every((_, idx) => checks[idx])

  function toggle(idx) {
    onChecks({
      ...etat.checks,
      [etape.id]: { ...checks, [idx]: !checks[idx] },
    })
  }

  function suivant() {
    if (i >= ETAPES.length - 1) {
      onTermine()
      return
    }
    onEtape(i + 1)
  }

  return (
    <Shell>
      <Bandeau />
      <Btn kind="soft" onClick={onRetour} style={{ marginBottom: 12 }}>← Mes souhaits</Btn>
      <Card style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 17, color: 'var(--heading)' }}>{SOUHAIT.prenom}</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
          Étape {i + 1} / {ETAPES.length} · {etape.titre}
        </div>
        <div style={{ marginTop: 10, height: 6, borderRadius: 99, background: 'var(--bg-alt)', overflow: 'hidden' }}>
          <div style={{ width: `${((i + (tousOk ? 1 : 0.4)) / ETAPES.length) * 100}%`, height: '100%', background: 'var(--accent)' }} />
        </div>
      </Card>

      {etat.termine ? (
        <Card style={{ marginBottom: 14, background: '#EAF3DE', borderColor: '#B4D9A0' }}>
          <div style={{ fontWeight: 700, color: '#3B6D11', marginBottom: 6 }}>Mission de formation terminée</div>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--text)' }}>
            Bravo — vous avez parcouru le fil « Mes souhaits ». Dans l’app réelle, chaque étape est enregistrée
            pour votre équipage ; ici tout reste sur cet appareil.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            <Btn onClick={onRecommencer}>Rejouer la démo</Btn>
            <Btn kind="soft" onClick={onRetour}>Retour à la liste</Btn>
          </div>
        </Card>
      ) : (
        <Card style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--heading)', marginBottom: 4 }}>{etape.titre}</div>
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 14 }}>{etape.sous}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {etape.checks.map((texte, idx) => {
              const on = !!checks[idx]
              return (
                <button
                  key={texte}
                  type="button"
                  onClick={() => toggle(idx)}
                  style={{
                    textAlign: 'left',
                    display: 'flex',
                    gap: 12,
                    alignItems: 'flex-start',
                    padding: '12px 14px',
                    borderRadius: 12,
                    border: on ? '2px solid var(--accent)' : '1px solid var(--border)',
                    background: on ? '#E6F7FA' : 'var(--card)',
                    cursor: 'pointer',
                    font: 'inherit',
                    color: 'var(--text)',
                  }}
                >
                  <span aria-hidden style={{
                    width: 22, height: 22, borderRadius: 6, flex: 'none',
                    border: on ? 'none' : '1.5px solid var(--border)',
                    background: on ? 'var(--accent)' : 'transparent',
                    color: '#fff', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700,
                  }}>{on ? '✓' : ''}</span>
                  <span style={{ fontSize: 14.5, lineHeight: 1.4 }}>{texte}</span>
                </button>
              )
            })}
          </div>
          <Btn onClick={suivant} disabled={!tousOk} style={{ width: '100%', marginTop: 16 }}>
            {i >= ETAPES.length - 1 ? 'Terminer la mission' : 'Étape suivante'}
          </Btn>
          {!tousOk && (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 8, textAlign: 'center' }}>
              Cochez tous les points pour continuer (comme les checklists terrain).
            </div>
          )}
        </Card>
      )}
    </Shell>
  )
}

function AfficheQr({ lien }) {
  return (
    <div style={{
      minHeight: '100dvh', background: '#0E4A5A', color: '#fff',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: 24, textAlign: 'center',
    }}>
      <div style={{ fontSize: 14, letterSpacing: '.08em', textTransform: 'uppercase', opacity: .85, marginBottom: 8 }}>
        Heart&apos;s Angels — soirée présentation
      </div>
      <h1 style={{ margin: '0 0 8px', fontSize: 'clamp(1.6rem, 5vw, 2.4rem)', fontWeight: 800 }}>
        Essayez « Mes souhaits »
      </h1>
      <p style={{ margin: '0 0 20px', maxWidth: 420, lineHeight: 1.5, opacity: .92 }}>
        Scannez le QR — aucun compte à créer. Parcours démo indépendant.
      </p>
      <div style={{ background: '#fff', padding: 16, borderRadius: 16 }}>
        <QrImg value={lien} size={260} />
      </div>
      <div style={{ marginTop: 16, fontSize: 13, opacity: .8, wordBreak: 'break-all', maxWidth: 480 }}>{lien}</div>
      <Link to="/demo/mes-souhaits" style={{ marginTop: 24, color: '#E6F7FA', fontWeight: 650 }}>Ouvrir la démo</Link>
    </div>
  )
}

function Bandeau() {
  return (
    <div style={{
      fontSize: 12.5, fontWeight: 650, color: '#185FA5', background: '#E6F1FB',
      border: '1px solid #B5D4F0', borderRadius: 10, padding: '8px 12px', marginBottom: 14, lineHeight: 1.4,
    }}>
      Démo soirée — hors application réelle. Rien n’est enregistré sur les serveurs Heart&apos;s Angels.
    </div>
  )
}

function Shell({ children }) {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)' }}>
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '16px 16px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10, background: 'var(--accent)', color: '#fff',
            display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14,
          }}>HA</div>
          <div>
            <div style={{ fontWeight: 800, color: 'var(--heading)', fontSize: 14 }}>Heart&apos;s Angels</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Démo Mes souhaits</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
