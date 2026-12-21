# Deployment on AWS

How Kioskitos runs in production, why it is built this way, and how to deploy it again.
Everything lives in one AWS Academy Learner Lab account, in `us-east-1`.

| | URL |
|---|---|
| Frontend | https://main.d1cdfbmrv15c6z.amplifyapp.com |
| API | https://api.kioskitos.app (health check: `/api/health`) |

## Architecture

```mermaid
flowchart LR
    user([Browser])
    google[Google<br/>Sign-In and Calendar]
    github[GitHub<br/>main branch]

    subgraph aws[AWS Academy, us-east-1]
        amplify[Amplify Hosting<br/>Next.js frontend]
        acm[ACM certificate<br/>api.kioskitos.app]
        secrets[Secrets Manager]

        subgraph vpc[Default VPC]
            subgraph eb[Elastic Beanstalk]
                alb[Application<br/>Load Balancer]
                ec2[EC2 t3.micro<br/>.NET API in Docker]
            end
            rds[(RDS<br/>PostgreSQL 16)]
        end
    end

    user -->|HTTPS| amplify
    user -->|HTTPS 443| alb
    alb -->|HTTP| ec2
    ec2 -->|TLS 5432| rds
    user -->|sign-in popup| google
    ec2 -->|token exchange, events| google
    github -->|build on every merge| amplify
    acm -.-> alb
    secrets -.->|environment variables| ec2
```

The browser loads the pages from Amplify and then calls the API directly, sending the user's JWT.
The load balancer terminates HTTPS and forwards the request to the container, which is the only
thing allowed to reach the database.

| Piece | Service | Created with |
|---|---|---|
| Frontend | Amplify Hosting, `WEB_COMPUTE` platform | AWS CLI; build steps in [`amplify.yml`](../amplify.yml) |
| API | Elastic Beanstalk, Docker on Amazon Linux 2023: one `t3.micro` and a load balancer | [`backend.yaml`](backend.yaml), stack `kioskitos-api` |
| Database | RDS PostgreSQL 16.15, `db.t4g.micro`, 20 GB, encrypted | [`database.yaml`](database.yaml), stack `kioskitos-db` |
| Certificate | ACM, validated by DNS | AWS CLI |
| Domain | `kioskitos.app`, registered and managed in Porkbun | Porkbun |
| Secrets | Secrets Manager | `kioskitos/backend` by hand; the database one by `database.yaml` |

The database has its own stack so that recreating the backend never touches the data. Deleting
the database stack leaves a final snapshot.

### Security

- **Database**: not publicly accessible. Its security group only accepts port 5432 from the
  security group of the API instances.
- **HTTPS**: Amplify and the load balancer serve HTTPS. Traffic from the load balancer to the
  container is plain HTTP inside the VPC; the API reads `X-Forwarded-Proto` to know the original
  scheme.
- **CORS**: the API only accepts the origins listed in `FrontendUrl`.
- **Secrets**: never in the repo or in the templates. CloudFormation reads them from Secrets
  Manager and passes them to Beanstalk as environment variables, so anyone with access to the
  Beanstalk console can see them.

### Decisions

| Decision | Reason |
|---|---|
| Elastic Beanstalk for the API | It creates and manages the instance, load balancer and logs from a Dockerfile. |
| No ECR | Beanstalk builds the image on the instance from the uploaded source, so there is no image to publish. If the instance ran out of memory while building, ECR would be the alternative. |
| Own domain and ACM certificate | The browser blocks calls from an HTTPS page to an HTTP API, and ACM needs a domain we control. CloudFront would have given a free HTTPS URL, but the lab denies access to it. |
| Migrations run when the API starts | Only the API can reach the database. Enabled by `Database__MigrateOnStartup`; if a migration fails, the API does not start. |
| Manual backend deploy | Learner Lab credentials expire with each session, so GitHub Actions cannot store them. |
| Existing lab roles | The lab does not allow creating IAM roles: Beanstalk uses `LabRole` and `LabInstanceProfile`. |

## Configuration

### Backend

Set by `backend.yaml` as Beanstalk environment variables.

| Variable | Source |
|---|---|
| `ConnectionStrings__Default` | Built from the outputs and secret of the database stack, with `SSL Mode=Require` |
| `Jwt__Key` | Secret `kioskitos/backend`; different from the local one |
| `Google__ClientSecret` | Secret `kioskitos/backend` |
| `Google__ClientId` | Parameter `GoogleClientId` |
| `Jwt__Issuer`, `Jwt__Audience` | Parameters, with defaults |
| `FrontendUrl` | Parameter; accepts several origins separated by commas |
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `Database__MigrateOnStartup` | `true` |

### Frontend

Set on the Amplify app. Next.js writes the `NEXT_PUBLIC_*` values into the bundle at build time,
so changing one requires a new build.

| Variable | Value |
|---|---|
| `AMPLIFY_MONOREPO_APP_ROOT` | `frontend` |
| `NEXT_PUBLIC_API_URL` | `https://api.kioskitos.app` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | The same client id as the backend |

### Outside AWS

| Where | What |
|---|---|
| Porkbun DNS | `CNAME api` → load balancer address (`LoadBalancerUrl` output) |
| Porkbun DNS | `CNAME` that validates the certificate. Keep it: ACM needs it to renew. |
| Google Cloud Console | The Amplify URL in *Authorized JavaScript origins*. No redirect URI is needed, because both flows use a popup. |

## Deploying a new version

**Frontend**: merge to `main`. Amplify builds and publishes it.

**Backend**: start the lab, copy its credentials (*AWS Details → AWS CLI*) into
`~/.aws/credentials` and, from the repo root on an updated `main`:

```bash
BUCKET=kioskitos-deploy-$(aws sts get-caller-identity --query Account --output text)
ZIP=$(bash scripts/package-backend.sh)      # zips the committed backend/ folder
aws s3 cp "$ZIP" "s3://$BUCKET/"

aws cloudformation deploy --stack-name kioskitos-api \
  --template-file infra/backend.yaml \
  --parameter-overrides SourceKey="$(basename "$ZIP")"

curl -i https://api.kioskitos.app/api/health
```

Parameters that are not listed keep their current value.

## Creating the environment from scratch

1. **App secret.** In Secrets Manager, create `kioskitos/backend` with the keys `Jwt__Key`
   (`openssl rand -base64 48`) and `Google__ClientSecret`.

2. **Database.**

   ```bash
   VPC=$(aws ec2 describe-vpcs --filters Name=is-default,Values=true \
     --query 'Vpcs[0].VpcId' --output text)
   aws cloudformation deploy --stack-name kioskitos-db \
     --template-file infra/database.yaml --parameter-overrides VpcId=$VPC
   ```

3. **Backend.** Create the bucket with `aws s3 mb "s3://$BUCKET"` and upload the zip as shown
   above. Then list the subnets and the current platform name:

   ```bash
   aws ec2 describe-subnets --filters Name=vpc-id,Values=$VPC \
     --query 'Subnets[].[SubnetId,AvailabilityZone]' --output text
   aws elasticbeanstalk list-available-solution-stacks \
     --query "SolutionStacks[?contains(@,'2023') && contains(@,'running Docker')]"
   ```

   Pick two subnets in different zones, avoiding `us-east-1e`, which does not offer `t3.micro`:

   ```bash
   aws cloudformation deploy --stack-name kioskitos-api \
     --template-file infra/backend.yaml --parameter-overrides \
     VpcId=$VPC SubnetIds=<subnet-1>,<subnet-2> \
     SourceBucket=$BUCKET SourceKey="$(basename "$ZIP")" \
     GoogleClientId=<client-id> SolutionStackName="<platform>"
   ```

4. **HTTPS.** Request the certificate, add both CNAME records in Porkbun, wait until it is issued
   and turn on the HTTPS listener:

   ```bash
   ARN=$(aws acm request-certificate --domain-name api.kioskitos.app \
     --validation-method DNS --query CertificateArn --output text)
   aws acm describe-certificate --certificate-arn $ARN \
     --query 'Certificate.DomainValidationOptions[0].ResourceRecord'
   aws acm wait certificate-validated --certificate-arn $ARN
   aws cloudformation deploy --stack-name kioskitos-api \
     --template-file infra/backend.yaml --parameter-overrides CertificateArn=$ARN
   ```

5. **Frontend.** The lab blocks the new Amplify console, so the app is created with the CLI. It
   needs the *AWS Amplify (us-east-1)* GitHub App installed on the repo and a short-lived GitHub
   token with the `admin:repo_hook` scope in `$TOKEN`:

   ```bash
   APP=$(aws amplify create-app --name kioskitos --platform WEB_COMPUTE \
     --repository https://github.com/proyecto-integrador-ATI/kioskitos \
     --access-token "$TOKEN" \
     --environment-variables AMPLIFY_MONOREPO_APP_ROOT=frontend,NEXT_PUBLIC_API_URL=https://api.kioskitos.app,NEXT_PUBLIC_GOOGLE_CLIENT_ID=<client-id> \
     --query app.appId --output text)
   aws amplify create-branch --app-id $APP --branch-name main \
     --framework "Next.js - SSR" --stage PRODUCTION --enable-auto-build
   aws amplify start-job --app-id $APP --branch-name main --job-type RELEASE
   ```

6. **Connect them.** Deploy `kioskitos-api` again with
   `FrontendUrl=https://main.<app-id>.amplifyapp.com`, and add that URL in Google Cloud Console.

## Costs and lab limits

The load balancer, the instance and the database use lab credit while they exist. Setting the
Beanstalk capacity to 0 instances and stopping RDS saves part of it, but the load balancer keeps
charging until the `kioskitos-api` stack is deleted. Recreating that stack changes the load
balancer address, so the `api` CNAME must be updated.

The API is not guaranteed to be up while the lab session is closed: on 2026-12-20, with the
session expired, it answered 502 while the frontend kept working. Before a demo, start the lab
early, check that RDS is *Available* and Beanstalk is *Ok*, and test `/api/health`.

## Troubleshooting

| Symptom | Where to look |
|---|---|
| A stack fails | `aws cloudformation describe-stack-events --stack-name <stack> --query "StackEvents[?contains(ResourceStatus,'FAILED')].[LogicalResourceId,ResourceStatusReason]"` |
| Stack in `ROLLBACK_COMPLETE` | Its creation failed: delete the stack and create it again. |
| `/api/health` does not answer | Beanstalk → Logs. Usually a missing variable, a failed migration or no connection to the database. |
| CORS error in the browser | `FrontendUrl` must match the frontend URL exactly, without a trailing `/`. |
| Google rejects the origin | The frontend URL is missing from *Authorized JavaScript origins*. |
| `ExpiredToken` in the AWS CLI | Copy the lab credentials again. |
