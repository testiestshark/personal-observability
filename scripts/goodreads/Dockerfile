FROM python:3.13-slim

WORKDIR /app

COPY scripts/goodreads/goodreads_sync.py scripts/goodreads/test_goodreads_sync.py ./

ENTRYPOINT ["python", "goodreads_sync.py"]
CMD ["sync"]
