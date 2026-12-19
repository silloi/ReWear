FROM python:3.13-slim
WORKDIR /service
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY closet.py main.py garment.py fallback.py products.py retailers.py ./
USER 65532
CMD ["gunicorn", "--bind", ":8080", "--workers", "1", "--threads", "6", "--timeout", "58", "main:app"]
