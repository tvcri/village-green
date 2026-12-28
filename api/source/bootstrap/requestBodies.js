'use strict'

const express = require('express')
const multer = require('multer')
const config = require('../utils/config')
const SmError = require('../utils/error')
const { hasPermission } = require('../utils/authz')

// The enrollment endpoints are the only public ones that take a body: an email
// and a PIN.
const MAX_PUBLIC_JSON_BODY = 16 * 1024

// Anthropic requests cap at 32MB and base64 inflates by 4/3.
const MAX_APPLICATION_PDF_MB = 20

// Reads request bodies into memory. Runs after the auth middleware and access
// gates, so a request they refuse, or one without a token, never has its body
// read. A request without a token goes on to the OAS security handler's 401.
function configureRequestBodies (app) {
  app.use('/api/enrollment', jsonParser(MAX_PUBLIC_JSON_BODY))
  app.use('/api', signedInOnly(jsonParser(parseInt(config.http.maxJsonBody))))
  // The only endpoint that takes a file.
  app.post('/api/applications/extract', signedInOnly(readApplicationPdf))
}

function jsonParser (limit) {
  return express.json({
    strict: false, // allow root to be any JSON value, per https://datatracker.ietf.org/doc/html/rfc7159#section-2
    limit
  })
}

function signedInOnly (middleware) {
  return (req, res, next) => req.userObject?.userId ? middleware(req, res, next) : next()
}

const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_APPLICATION_PDF_MB * 1024 * 1024,
    files: 1,
    fields: 0
  }
}).single('importFile')

function readApplicationPdf (req, res, next) {
  if (!hasPermission(req.userObject, 'person:write')) return next(new SmError.PrivilegeError())
  uploadPdf(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return next(new SmError.ClientError(`PDF exceeds the ${MAX_APPLICATION_PDF_MB}MB limit for extraction.`))
    }
    if (err instanceof multer.MulterError) return next(new SmError.ClientError(err.message))
    next(err)
  })
}

module.exports = configureRequestBodies
