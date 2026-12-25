FROM python:3.13-slim

WORKDIR /app

# Without this, stdout reaches the log only at exit, after every error on stderr.
ENV PYTHONUNBUFFERED=1

COPY scripts/garmin/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY scripts/garmin/garmin_sync.py scripts/garmin/test_garmin_sync.py ./

ENTRYPOINT ["python", "garmin_sync.py"]
CMD ["sync"]
