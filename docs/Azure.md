# Azure App Service

Use an owner-controlled Azure subscription and GitHub repository. This project targets a single Windows App Service instance running .NET 10. Select Free F1 when available in the chosen region. Verify the displayed cost before creating resources. For a staging demonstration use a separate free app with its own data path and configuration if your subscription permits.

## Provision with the Azure portal

[Open the EventHub deployment template in Azure](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2Fatharvabokade04%2FEventHub%2Fmain%2Fdeploy%2Fazuredeploy.json). Select a resource group and an F1-supported region. Enter the administrator credentials and a random JWT signing key. Review the deployment and its displayed cost. The template creates the Windows F1 plan, app, deployment identity, GitHub production federation and app-scoped Website Contributor assignment. Your Azure account needs permission to create those resources and assign the role. Copy the four deployment outputs into GitHub as described in step 4, then run the workflow on main. Only capture screenshots after verifying the live health endpoint.

## Manual setup and deployment

1. Create a resource group and a Windows App Service using the .NET 10 stack. Enable HTTPS Only. Obtain the actual default hostname from the Overview screen.
2. Under Environment variables add JWT_KEY (a generated secret of at least 32 random bytes), ADMIN_EMAIL and ADMIN_PASSWORD (12–128 characters). Set EVENTHUB_DATA to a writable persistent directory under the App Service home, for example D:\home\data\EventHub on Windows where HOME is D:\home. Verify HOME in the App Service console. Keep the database outside wwwroot. Restart after saving settings.
3. Create a user-assigned managed identity. Grant it Website Contributor scoped to this web app. Add a federated credential for GitHub Actions, your repository, entity type Environment, name production. Use the GitHub organization or personal account that owns the repository.
4. In GitHub create the production environment. Add AZURE_CLIENT_ID (managed identity client ID), AZURE_TENANT_ID and AZURE_SUBSCRIPTION_ID as environment secrets. Add AZURE_WEBAPP_NAME as a **repository variable** so the workflow can evaluate its job condition.
5. Merge the application into main or run the EventHub workflow manually on main. Inspect build, tests and deploy. Open the output URL and /health. Sign in as the bootstrap admin and generate a recovery code. Remove ADMIN_EMAIL and ADMIN_PASSWORD from app settings after initial setup.
6. Open Log stream in Azure for startup and request diagnostics. Restart the app and confirm a test event persists. Capture the address and the successful run for the submission.

The deployment job requires the owner's Azure configuration. A skipped deployment is not evidence of a live application. Keep the application on one instance. Before scale-out, migrate SQLite to a transactional server database and retest queue concurrency. Back up the database while the app is stopped.

[Microsoft App Service quickstart](https://learn.microsoft.com/azure/app-service/quickstart-dotnetcore) · [GitHub Actions and Azure OIDC](https://learn.microsoft.com/azure/app-service/deploy-github-actions)
