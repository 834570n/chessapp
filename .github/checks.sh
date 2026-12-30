# What must pass before a change goes live: one command per line. The pipeline runs this file, and so do we before
# pushing: bash -ex .github/checks.sh
npm test
npm run build
# Also check the layout in Safari's engine, which finds problems Chrome doesn't. GitHub has it already; here it is fetched
# the first time (100 MB). Where that isn't possible the other tests still run.
if [ -n "$CI" ] || npx playwright install --with-deps webkit; then export WEBKIT=1; fi
npm run test:browser
