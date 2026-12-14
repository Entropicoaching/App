// ORDRE 4157: udløbne eller brugte links fra mails giver en dansk besked, og
// invitationen glemmes, når den er brugt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { linkFejl, adresseUdenLinkFejl, adresseUdenInvitation, LINK_UDLOEBET, LINK_FEJL } from './adgangLink.mjs'

test('Supabases udløbne link i hash giver beskeden om udløbet eller brugt link', () => {
  assert.equal(linkFejl('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', ''), LINK_UDLOEBET)
})

test('samme fejl i ?-delen (PKCE) fanges også', () => {
  assert.equal(linkFejl('', '?error=access_denied&error_code=otp_expired'), LINK_UDLOEBET)
})

test('ukendt linkfejl giver en neutral besked, ikke tavshed', () => {
  assert.equal(linkFejl('#error=server_error&error_description=Database+error', ''), LINK_FEJL)
})

test('almindelige adresser og invitationen er ikke fejl', () => {
  assert.equal(linkFejl('', ''), null)
  assert.equal(linkFejl('', '?opret=1&mail=ny%40e2e.invalid'), null)
  assert.equal(linkFejl('#type=recovery&access_token=x', ''), null)
})

test('fejlfelter fjernes fra adressen, invitationen bevares', () => {
  assert.equal(adresseUdenLinkFejl('/', '?opret=1&mail=ny%40e2e.invalid&error=access_denied&error_code=otp_expired'), '/?opret=1&mail=ny%40e2e.invalid')
  assert.equal(adresseUdenLinkFejl('/', ''), '/')
})

test('brugt invitation: opret og mail fjernes, andre felter bliver', () => {
  assert.equal(adresseUdenInvitation('/', '?opret=1&mail=ny%40e2e.invalid'), '/')
  assert.equal(adresseUdenInvitation('/app', '?opret=1&mail=x%40y.dk&e2e=1'), '/app?e2e=1')
})
