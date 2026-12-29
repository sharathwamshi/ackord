const JUnitReporter = require('mocha-junit-reporter')
const Mochawesome = require('mochawesome')

function MultiReporter(runner, options) {
  const opts = (options && options.reporterOptions) || {}
  const junitOptions = {
    reporterOptions: {
      mochaFile: 'cypress/reports/junit/results-[hash].xml',
      toConsole: false,
      ...(opts.junit || {}),
    },
  }
  const mochawesomeOptions = {
    reporterOptions: {
      reportDir: 'cypress/reports/html',
      overwrite: false,
      html: true,
      json: true,
      charts: true,
      embeddedScreenshots: true,
      inlineAssets: true,
      ...(opts.mochawesome || {}),
    },
  }
  const junit = new JUnitReporter(runner, junitOptions)
  const mochawesome = new Mochawesome(runner, mochawesomeOptions)

  this.done = (failures, fn) => {
    const finish = () => {
      if (typeof junit.done === 'function') {
        junit.done(failures, fn)
      } else if (typeof fn === 'function') {
        fn(failures)
      }
    }
    if (typeof mochawesome.done === 'function') {
      mochawesome.done(failures, finish)
    } else {
      finish()
    }
  }
}

module.exports = MultiReporter
