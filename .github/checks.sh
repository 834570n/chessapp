# What must pass before a change goes live: one command per line. The pipeline runs this file, and so do we before
# pushing: bash -ex .github/checks.sh
npm test
npm run build
if [ -n "$CI" ]; then export WEBKIT=1; fi # on GitHub, also check the layout in Safari's engine
npm run test:browser
