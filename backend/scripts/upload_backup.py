"""Copy a database dump to R2 under backups/ (called by deploy/backup.sh).

Reads the dump from standard input and stores it as backups/<name>:

    python scripts/upload_backup.py infrascan-20261129T033000Z.dump < file.dump

Uses the same R2_* settings as the app. R2 keeps the copy until you delete
it; add a lifecycle rule on the backups/ prefix to expire old ones.
"""

import os
import re
import sys

import boto3


def main(name: str) -> int:
    if not re.fullmatch(r"[A-Za-z0-9._-]+", name):
        print("The backup name may only contain letters, digits, '.', '_' and '-'.", file=sys.stderr)
        return 2
    s3 = boto3.client(
        "s3",
        endpoint_url=os.environ["R2_ENDPOINT"],
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )
    key = f"backups/{name}"
    s3.upload_fileobj(sys.stdin.buffer, os.environ["R2_BUCKET"], key)
    print(f"uploaded {name} to r2://{os.environ['R2_BUCKET']}/{key}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1]))
