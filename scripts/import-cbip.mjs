#!/usr/bin/env node
/**
 * Recharge le référentiel CBIP (installeur/data/cbip_produits.json.gz)
 * via RPC cbip_upsert_batch — service role uniquement.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/import-cbip.mjs
 */
import { createClient } from '@supabase/supabase-js'
import { createGunzip } from 'node:zlib'
import { createReadStream } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY requis.')
  process.exit(1)
}

const gz = join(dirname(fileURLToPath(import.meta.url)), '../installeur/data/cbip_produits.json.gz')
const chunks = []
await pipeline(createReadStream(gz), createGunzip(), async function* (source) {
  for await (const c of source) chunks.push(c)
})
const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
const admin = createClient(url, key)
const size = 400
let total = 0
for (let i = 0; i < data.length; i += size) {
  const part = data.slice(i, i + size)
  const { data: n, error } = await admin.rpc('cbip_upsert_batch', { p: part })
  if (error) {
    console.error(error)
    process.exit(1)
  }
  total += Number(n) || part.length
  console.log(`… ${Math.min(i + size, data.length)} / ${data.length}`)
}
console.log(`OK — ${total} lignes upsert.`)
