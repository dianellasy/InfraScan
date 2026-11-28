"""Copy a database dump to R2 under backups/ (called by deploy/backup.sh).

Uses the same R2_* settings as the app. R2 keeps the copy until you delete
it; add a lifecycle rule on the backups/ prefix to expire old ones.
"""

import os
import sys
from pathlib import Path

import boto3


def main(path: str) -> int:
    source = Path(path)
    s3 = boto3.client(
        "s3",
        endpoint_url=os.environ["R2_ENDPOINT"],
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )
    key = f"backups/{source.name}"
    s3.upload_file(str(source), os.environ["R2_BUCKET"], key)
    print(f"uploaded {source.name} to r2://{os.environ['R2_BUCKET']}/{key}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1]))
