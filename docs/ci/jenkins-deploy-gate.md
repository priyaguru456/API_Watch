# Jenkins — APIWatch Deploy Gate Example

> **Documentation Example Only** — This file is a reference snippet for integrating `apiwatch gate` into a Jenkins `Jenkinsfile`.

## Usage

1. Configure a Jenkins Secret Text credential (`apiwatch-api-key`) with `gate:read` and `deployments:write` scopes.
2. Invoke `apiwatch gate <service> --env prod --json` and inspect the exit code (`0` = ALLOW, `10` = WARN, `20` = BLOCK).
3. Attach the signed `proof` object when recording the deployment.

```groovy
pipeline {
  agent any

  environment {
    APIWATCH_API_KEY = credentials('apiwatch-api-key')
    APIWATCH_API_URL = 'https://api.apiwatch.example/v1'
    SERVICE_NAME     = 'payments-api'
    TARGET_ENV       = 'prod'
  }

  stages {
    stage('Deploy Gate Check') {
      steps {
        script {
          def status = sh(
            script: "npx @apiwatch/cli gate ${SERVICE_NAME} --env ${TARGET_ENV} --json > gate-verdict.json",
            returnStatus: true
          )

          def verdict = readJSON file: 'gate-verdict.json'
          env.GATE_PROOF = groovy.json.JsonOutput.toJson(verdict.proof)

          if (status == 20) {
            error("Deployment blocked by APIWatch Deploy Gate: ${verdict.reasons}")
          } else if (status == 10) {
            unstable("APIWatch Deploy Gate returned WARN — proceeding with caution")
          } else if (status != 0) {
            error("APIWatch Deploy Gate check failed with exit code ${status}")
          }
        }
      }
    }

    stage('Deploy') {
      steps {
        sh 'echo "Deploying ${SERVICE_NAME} (${GIT_COMMIT}) to ${TARGET_ENV}..."'
      }
    }

    stage('Record Deployment & Gate Proof') {
      steps {
        sh '''
          curl -sfS -X POST "${APIWATCH_API_URL}/deployments" \
            -H "X-API-Key: ${APIWATCH_API_KEY}" \
            -H "Content-Type: application/json" \
            -d "{\\"serviceId\\":\\"${SERVICE_NAME}\\",\\"environment\\":\\"${TARGET_ENV}\\",\\"version\\":\\"${GIT_COMMIT}\\",\\"status\\":\\"SUCCEEDED\\",\\"gateProof\\":${GATE_PROOF}}"
        '''
      }
    }
  }
}
```
