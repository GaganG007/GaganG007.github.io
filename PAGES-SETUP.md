# Publish ZENO on GitHub Pages

Repository: https://github.com/GaganG007/GaganG007.github.io
Expected site: https://gagang007.github.io/

## One-time setup

1. Upload the **contents** of the ZENO release's `public/` folder into this repository's root. Do not upload the parent `ZENO-V1.0` directory.
2. In GitHub, open Settings → Pages.
3. Under Build and deployment, set Source to **GitHub Actions**.
4. Open Actions and confirm the **Deploy ZENO to GitHub Pages** workflow completes.
5. Check the site root, `/get-zeno.html`, `/app/`, `/app/manifest.webmanifest` and `/app/sw.js`.

## Future releases

For future ZENO releases, update the files in the repository root from the new release's `public/` folder and commit the changes to `main`. The workflow automatically deploys each commit. Test the installed PWA's in-app update prompt after deployment.

## Notes

- Keep the app at `/app/` on the same HTTPS origin.
- Do not rename the repository or change the website origin after testers install ZENO.
- GitHub Pages is static hosting. PHP endpoints such as `api/contact.php` do not execute there and need a static-friendly external service or a separate backend.
- Each tester's IndexedDB remains local to their own browser/app origin; deploying new files does not upload their personal workspace data.
