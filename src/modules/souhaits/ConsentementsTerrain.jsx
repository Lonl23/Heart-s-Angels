import { useState } from 'react'
import { Btn, Flash } from '@/components/ui'
import {
  AUTORISATION_PHOTOS, lblAutorisationPhotos, normaliserAutorisationPhotos,
} from './missionSchema'
import { uploadDocSejour, TAILLE_MAX_DOC_SEJOUR } from './sejour'

function bloc(m, cle) {
  const src = m?.rencontre?.[cle]
  return src && typeof src === 'object' ? src : {}
}

/** Consentement libre & éclairé validé (signature tablette ou scan). */
export function consentementLibreOk(m) {
  const c = bloc(m, 'consentement')
  if (c.signature && c.accepte !== false) return true
  if (c.document_signe?.path) return true
  return false
}

/** Droit à l’image validé (signature / scan) ou niveau déjà encodé en préparation. */
export function consentementPhotosOk(m) {
  const p = bloc(m, 'photos')
  if (p.signature || p.document_signe?.path) return true
  return !!normaliserAutorisationPhotos(m?.autorisation_photos)
}

export function libellePhotosConsentement(m) {
  const p = bloc(m, 'photos')
  const n = normaliserAutorisationPhotos(p.niveau || m?.autorisation_photos)
  return lblAutorisationPhotos(n) || (n ? String(n) : 'Non renseigné')
}

/**
 * À la prise en charge : numériser / valider les consentements manquants.
 * Enregistre via patch_mission_cle (rencontre + drapeaux).
 */
export default function ConsentementsTerrain({
  m,
  souhaitId,
  souhait,
  onPatch,
  locked,
  optionnel,
}) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [niveauPhoto, setNiveauPhoto] = useState(
    () => normaliserAutorisationPhotos(m?.autorisation_photos) || 'oui',
  )

  const consOk = consentementLibreOk(m)
  const photosOk = consentementPhotosOk(m)
  if (consOk && photosOk) {
    return (
      <div style={{ fontSize: 13.5, color: '#3B6D11', lineHeight: 1.45 }}>
        Consentement libre & éclairé : validé.
        <br />
        Photos : {libellePhotosConsentement(m)}.
      </div>
    )
  }

  async function joindre(cle, file) {
    if (!file || locked || !souhaitId) return
    if (file.size > TAILLE_MAX_DOC_SEJOUR) {
      setErr('Fichier trop volumineux.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const doc = await uploadDocSejour(
        souhaitId,
        cle === 'consentement' ? 'consentement-signe' : 'droit-image-signe',
        file,
      )
      const prev = bloc(m, cle)
      const nom = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join(' ')
      const nextBloc = {
        ...prev,
        nom: prev.nom || nom,
        date: prev.date || new Date().toISOString().slice(0, 10),
        document_signe: doc,
        accepte: cle === 'consentement' ? true : prev.accepte,
        niveau: cle === 'photos'
          ? (normaliserAutorisationPhotos(niveauPhoto) || prev.niveau || 'oui')
          : prev.niveau,
      }
      const rencontre = {
        ...(m?.rencontre || {}),
        [cle]: nextBloc,
      }
      await onPatch({
        rencontre,
        ...(cle === 'consentement' ? { consentement: true } : {}),
        ...(cle === 'photos'
          ? { autorisation_photos: nextBloc.niveau || niveauPhoto || 'oui' }
          : {}),
      })
    } catch (e) {
      setErr(e.message || 'Envoi impossible.')
    }
    setBusy(false)
  }

  async function validerNiveauPhotosSeul() {
    if (locked) return
    const n = normaliserAutorisationPhotos(niveauPhoto) || 'oui'
    setBusy(true)
    setErr(null)
    try {
      const prev = bloc(m, 'photos')
      const rencontre = {
        ...(m?.rencontre || {}),
        photos: {
          ...prev,
          niveau: n,
          accepte: n !== 'refus',
          date: prev.date || new Date().toISOString().slice(0, 10),
        },
      }
      await onPatch({ rencontre, autorisation_photos: n })
    } catch (e) {
      setErr(e.message || 'Enregistrement impossible.')
    }
    setBusy(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {optionnel && (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          Formation : vous pouvez passer sans scan, mais le récap affichera l’état.
        </p>
      )}
      {err && <Flash kind="err">{err}</Flash>}

      {!consOk && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>Consentement libre & éclairé</div>
          <p style={{ margin: '0 0 8px', fontSize: 13.5, color: '#BA7517', lineHeight: 1.45 }}>
            Non validé en préparation — photographiez / numérisez le document signé à la prise en charge.
          </p>
          <label
            className="ha-check-btn"
            style={{ display: 'inline-flex', cursor: busy || locked ? 'not-allowed' : 'pointer', margin: 0, opacity: busy || locked ? 0.6 : 1 }}
          >
            {busy ? '…' : 'Photographier le consentement'}
            <input
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              hidden
              disabled={busy || locked}
              onChange={e => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) joindre('consentement', f)
              }}
            />
          </label>
        </div>
      )}

      {!photosOk && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>Consentement photos</div>
          <p style={{ margin: '0 0 8px', fontSize: 13.5, color: '#BA7517', lineHeight: 1.45 }}>
            Non validé en préparation — indiquez si le patient autorise les photos, puis scannez le droit à l’image si besoin.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
            {AUTORISATION_PHOTOS.map(o => (
              <label key={o.v} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                <input
                  type="radio"
                  name="niveau-photo-terrain"
                  checked={niveauPhoto === o.v}
                  disabled={busy || locked}
                  onChange={() => setNiveauPhoto(o.v)}
                />
                {o.l}
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn kind="soft" disabled={busy || locked} onClick={validerNiveauPhotosSeul}>
              Enregistrer le choix
            </Btn>
            <label
              className="ha-check-btn"
              style={{ display: 'inline-flex', cursor: busy || locked ? 'not-allowed' : 'pointer', margin: 0, opacity: busy || locked ? 0.6 : 1 }}
            >
              Photographier le droit à l’image
              <input
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                hidden
                disabled={busy || locked}
                onChange={e => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) joindre('photos', f)
                }}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
