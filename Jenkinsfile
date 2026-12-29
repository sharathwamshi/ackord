pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    timeout(time: 25, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20', artifactNumToKeepStr: '10'))
    skipDefaultCheckout(true)
  }

  parameters {
    choice(name: 'BROWSER', choices: ['chrome', 'edge', 'firefox'], description: 'Browser for Cypress E2E regression')
    string(name: 'SPEC', defaultValue: 'cypress/e2e/**/*.cy.js', description: 'Spec glob to execute')
  }

  environment {
    CI = 'true'
    // Optional: bind Jenkins credential IDs to override ephemeral test admin creds
    // CYPRESS_ADMIN_EMAIL = credentials('ackord-e2e-admin-email')
    // CYPRESS_ADMIN_PASSWORD = credentials('ackord-e2e-admin-password')
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
        script {
          if (isUnix()) {
            sh 'rm -rf web/cypress/screenshots web/cypress/videos web/cypress/reports'
          } else {
            bat 'if exist web\\cypress\\screenshots rmdir /s /q web\\cypress\\screenshots'
            bat 'if exist web\\cypress\\videos rmdir /s /q web\\cypress\\videos'
            bat 'if exist web\\cypress\\reports rmdir /s /q web\\cypress\\reports'
          }
        }
      }
    }

    stage('Environment & Dependency Setup') {
      steps {
        script {
          if (isUnix()) {
            sh 'node -v'
            sh 'npm -v'
            sh 'python3 --version'
            sh 'test -d .venv || python3 -m venv .venv'
            sh '.venv/bin/python -m pip install --disable-pip-version-check -r backend/requirements.txt'
            dir('web') {
              sh 'npm ci'
              sh 'npx cypress verify'
            }
            env.PYTHON = "${pwd()}/.venv/bin/python"
          } else {
            bat 'node -v'
            bat 'npm -v'
            bat '''
where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  python -m venv .venv
) else (
  if not exist ".tools\\python\\python.exe" (
    if not exist ".tools" mkdir ".tools"
    curl.exe --fail --location --silent --show-error --output ".tools\\python-installer.exe" "https://www.python.org/ftp/python/3.13.17/python-3.13.17-amd64.exe"
    if errorlevel 1 exit /b 1
    certutil -hashfile ".tools\\python-installer.exe" SHA256 | findstr /i /c:"5da012101ba2e17113a9a1cd901e9ce1441086f2b7ecb5de06ec94163899a190" >nul
    if errorlevel 1 (
      echo Python installer SHA-256 verification failed.
      exit /b 1
    )
    ".tools\\python-installer.exe" /quiet InstallAllUsers=0 PrependPath=0 Include_test=0 Include_pip=1 TargetDir="%WORKSPACE%\\.tools\\python"
    if errorlevel 1 exit /b 1
  )
  ".tools\\python\\python.exe" -m venv .venv
)
'''
            bat '.venv\\Scripts\\python.exe --version'
            bat '.venv\\Scripts\\python.exe -m pip install --disable-pip-version-check -r backend\\requirements.txt'
            dir('web') {
              bat 'npm ci'
              bat 'npx cypress verify'
            }
            env.PYTHON = "${pwd()}\\.venv\\Scripts\\python.exe"
          }
        }
      }
    }

    stage('Build Web App') {
      steps {
        dir('web') {
          script {
            if (isUnix()) {
              sh 'npm run build'
            } else {
              bat 'npm run build'
            }
          }
        }
      }
    }

    stage('Cypress E2E Tests') {
      steps {
        dir('web') {
          script {
            def cmd = "npm run test:e2e -- --browser ${params.BROWSER} --spec \"${params.SPEC}\""
            if (isUnix()) {
              sh cmd
            } else {
              bat cmd
            }
          }
        }
      }
    }
  }

  post {
    always {
      junit allowEmptyResults: true, testResults: 'web/cypress/reports/junit/*.xml'
      archiveArtifacts(
        artifacts: 'web/cypress/screenshots/**/*,web/cypress/videos/**/*,web/cypress/reports/**/*',
        allowEmptyArchive: true
      )
    }
    cleanup {
      script {
        if (isUnix()) {
          sh 'pkill -f "run.py" || true'
        } else {
          bat 'echo Process-tree cleanup handled by web/scripts/run-e2e.js'
        }
      }
    }
  }
}

// CI-only by design. Before adding deployment, agree on the staging/production
// target and Jenkins credential IDs. Keep deploy commands and credentials out
// of this pipeline until those details are approved.
//
// stage('Deploy (disabled)') {
//   steps {
//     input message: 'Deploy after the target and Jenkins credential IDs are confirmed?'
//     // Add an approved target-specific deployment step here.
//   }
// }
