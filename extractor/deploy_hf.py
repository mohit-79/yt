import os
import secrets
from pathlib import Path
from huggingface_hub import HfApi

TOKEN = os.environ["HF_TOKEN"].strip()
SPACE_NAME = "yt-extractor"
EXTRACTOR_DIR = Path(__file__).resolve().parent


def main() -> None:
    api = HfApi(token=TOKEN)
    user = api.whoami()["name"]
    repo_id = f"{user}/{SPACE_NAME}"

    api.create_repo(
        repo_id=repo_id,
        repo_type="space",
        space_sdk="docker",
        private=False,
        exist_ok=True,
    )

    secret_val = secrets.token_urlsafe(18)
    api.add_space_secret(repo_id=repo_id, key="EXTRACTOR_SECRET", value=secret_val)

    for fname in ("Dockerfile", "app.py", "requirements.txt", "README.md"):
        fpath = EXTRACTOR_DIR / fname
        api.upload_file(
            path_or_fileobj=str(fpath),
            path_in_repo=fname,
            repo_id=repo_id,
            repo_type="space",
        )

    space_url = f"https://{user}-{SPACE_NAME}.hf.space".lower()
    print(f"SPACE_URL={space_url}")
    print(f"EXTRACTOR_SECRET={secret_val}")


if __name__ == "__main__":
    main()
