# Release change detection

`service-map.json` maps repository paths to the container image they are built into. `detect_changes.py` diffs the last deployed ref (for example the `deployed/preprod` tag) against the commit being released. It reports:

- `images`: the images to rebuild.
- `release`: whether a Helm release is needed. Changes under `releasePaths` need a release without rebuilding any image.
- `matrix`: a GitHub Actions build matrix with each image's build context and Dockerfile.

Paths are either exact files or `dir/**` prefixes. Files that are not baked into an image, such as tests, docs and compose files, select nothing.

Run it locally:

```sh
python3 infrastructure/ci/detect_changes.py --base deployed/preprod --head HEAD
```

When the base ref does not exist (first release), or `--force-all` is passed, every image is selected. Workflows call it through `infrastructure/ci/actions/detect-changes`, which needs a checkout with full history and tags.

`tests/unit/test_detect_changes.py` fails when a Dockerfile `COPY` source is not covered by that image's paths. Update `service-map.json` together with any Dockerfile change.
