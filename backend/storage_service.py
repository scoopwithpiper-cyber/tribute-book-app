from __future__ import annotations

import logging
import os
from typing import Optional

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

logger = logging.getLogger(__name__)


class StorageService:
    """
    S3-compatible object storage service (Backblaze B2 supported).
    Falls back gracefully when storage env vars are not configured.
    """

    def __init__(self):
        self.bucket = os.getenv("B2_BUCKET", "").strip()
        self.region = os.getenv("B2_REGION", "").strip() or "us-west-002"
        self.endpoint = os.getenv("B2_ENDPOINT", "").strip()
        self.access_key = os.getenv("B2_ACCESS_KEY_ID", "").strip()
        self.secret_key = os.getenv("B2_SECRET_ACCESS_KEY", "").strip()
        self.public_base_url = os.getenv("B2_PUBLIC_BASE_URL", "").strip().rstrip("/")

        self.enabled = bool(
            self.bucket and self.endpoint and self.access_key and self.secret_key
        )
        self._client = None

        if self.enabled:
            self._client = boto3.client(
                "s3",
                endpoint_url=self.endpoint,
                aws_access_key_id=self.access_key,
                aws_secret_access_key=self.secret_key,
                region_name=self.region,
                config=Config(signature_version="s3v4"),
            )
            logger.info("Object storage enabled (bucket=%s)", self.bucket)
        else:
            logger.warning("Object storage disabled - B2 env vars not fully configured")

    def build_key(self, *parts: str) -> str:
        return "/".join(p.strip("/").replace("\\", "/") for p in parts if p)

    def public_url(self, key: str) -> str:
        if self.public_base_url:
            return f"{self.public_base_url}/{key.lstrip('/')}"
        return f"{self.endpoint.rstrip('/')}/{self.bucket}/{key.lstrip('/')}"

    def upload_bytes(self, key: str, data: bytes, content_type: Optional[str] = None) -> bool:
        if not self.enabled:
            return False
        try:
            kwargs = {
                "Bucket": self.bucket,
                "Key": key,
                "Body": data,
            }
            if content_type:
                kwargs["ContentType"] = content_type
            self._client.put_object(**kwargs)
            return True
        except (BotoCoreError, ClientError) as e:
            logger.error("Storage upload failed for key=%s: %s", key, e)
            return False

    def get_bytes(self, key: str) -> Optional[bytes]:
        if not self.enabled:
            return None
        try:
            resp = self._client.get_object(Bucket=self.bucket, Key=key)
            return resp["Body"].read()
        except self._client.exceptions.NoSuchKey:
            return None
        except (BotoCoreError, ClientError) as e:
            logger.error("Storage download failed for key=%s: %s", key, e)
            return None

    def exists(self, key: str) -> bool:
        if not self.enabled:
            return False
        try:
            self._client.head_object(Bucket=self.bucket, Key=key)
            return True
        except Exception:
            return False

    def delete(self, key: str) -> bool:
        if not self.enabled:
            return False
        try:
            self._client.delete_object(Bucket=self.bucket, Key=key)
            return True
        except (BotoCoreError, ClientError) as e:
            logger.error("Storage delete failed for key=%s: %s", key, e)
            return False


storage = StorageService()
