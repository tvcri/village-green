'use strict'

const SmError = require('../utils/error')
const VillageService = require('../service/VillageService')
const ApplicationImportService = require('../service/ApplicationImportService')
const { hasPermission } = require('../utils/authz')

module.exports.extractApplication = async function extractApplication (req, res, next) {
  try {
    // Extraction feeds the person-import flow and each call bills Anthropic
    // tokens. Federation-scoped: import has no village context until the
    // operator resolves one from the PDF. requestBodies.js makes the same check
    // before it reads the file.
    if (!hasPermission(req.userObject, 'person:write')) {
      throw new SmError.PrivilegeError()
    }
    if (!req.file) {
      throw new SmError.ClientError('No file provided. Attach a PDF as the importFile field.')
    }
    if (req.file.mimetype !== 'application/pdf') {
      throw new SmError.ClientError('File must be a PDF.')
    }
    const { data, usage } = await ApplicationImportService.extractFromPdf(req.file.buffer)
    // queryVillages returns [] unless allVillages/grants bypass its grant-based
    // filter; village resolution here needs the full list regardless of the
    // operator's own village grants.
    const villages = await VillageService.queryVillages({ allVillages: true })
    res.json(ApplicationImportService.assembleResponse(data, villages, usage))
  }
  catch (err) {
    next(err)
  }
}
