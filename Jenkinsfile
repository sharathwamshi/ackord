pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
  }

  environment {
    CI = 'true'
  }

  stages {
    stage('Check toolchain') {
      steps {
        script {
          if (isUnix()) {
            sh 'node --version'
            sh 'npm --version'
            sh 'python3 --version'
          } else {
            bat 'node --version'
            bat 'npm --version'
            bat 'python --version'
          }
        }
      }
    }

    stage('Install dependencies') {
      steps {
        script {
          if (isUnix()) {
            sh 'python3 -m venv .venv'
            sh '.venv/bin/python -m pip install -r backend/requirements.txt'
            dir('web') {
              sh 'npm ci'
            }
            env.PYTHON = "${pwd()}/.venv/bin/python"
          } else {
            bat 'python -m venv .venv'
            bat '.venv\\Scripts\\python.exe -m pip install -r backend\\requirements.txt'
            dir('web') {
              bat 'npm ci'
            }
            env.PYTHON = "${pwd()}\\.venv\\Scripts\\python.exe"
          }
        }
      }
    }

    stage('Build web') {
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

    stage('Run E2E tests') {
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
  }

  post {
    always {
      archiveArtifacts artifacts: 'web/cypress/screenshots/**/*,web/cypress/videos/**/*', allowEmptyArchive: true
    }
  }
}
