# Pinned by digest, so a rebuild cannot pick up a different Python or Debian. The tag is only a
# label: Docker uses the digest. To move it, see "Upgrading on purpose" in docs/integrations/GARMIN.md.
FROM python:3.13-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f

WORKDIR /app

# Without this, stdout reaches the log only at exit, after every error on stderr.
ENV PYTHONUNBUFFERED=1

COPY scripts/garmin/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --require-hashes -r requirements.txt

COPY scripts/garmin/garmin_sync.py scripts/garmin/test_garmin_sync.py ./

ENTRYPOINT ["python", "garmin_sync.py"]
CMD ["sync"]
