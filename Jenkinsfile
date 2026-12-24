pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    skipDefaultCheckout(true)
  }

  environment {
    CI = 'true'
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Environment & Dependency Setup') {
      steps {
        script {
          if (isUnix()) {
            sh 'node -v'
            sh 'npm -v'
            sh 'python3 --version'
            sh 'pip --version'
            sh 'python3 -m venv .venv'
            sh '.venv/bin/python -m pip install -r backend/requirements.txt'
            dir('web') {
              sh 'npm ci'
            }
            env.PYTHON = "${pwd()}/.venv/bin/python"
          } else {
            bat 'node -v'
            bat 'npm -v'
            bat '''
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
".tools\\python\\python.exe" --version
'''
            bat '".tools\\python\\python.exe" -m pip --version'
            bat '".tools\\python\\python.exe" -m venv .venv'
            bat '.venv\\Scripts\\python.exe -m pip install -r backend\\requirements.txt'
            dir('web') {
              bat 'npm ci'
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

    stage('Cypress Electron E2E Tests') {
      steps {
        dir('web') {
          script {
            if (isUnix()) {
              sh 'npm run test:e2e -- --browser electron'
            } else {
              bat 'npm run test:e2e -- --browser electron'
            }
          }
        }
      }
    }

    stage('Artifact Archiving') {
      steps {
        script {
          if (!fileExists('web/cypress/videos')) {
            error('Cypress video output is missing at web/cypress/videos.')
          }
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts(
        artifacts: 'web/cypress/screenshots/**/*,web/cypress/videos/**/*',
        allowEmptyArchive: false
      )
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
