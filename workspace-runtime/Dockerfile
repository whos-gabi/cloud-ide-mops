FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        bash \
        ca-certificates \
        curl \
        git \
        python3 \
        python3-pip \
        python3-venv \
        nodejs \
        npm \
        build-essential \
        openjdk-21-jdk-headless \
    && rm -rf /var/lib/apt/lists/*

# The Run button executes TypeScript (.ts, .tsx) files with tsx.
RUN npm install -g tsx@4 && npm cache clean --force

WORKDIR /workspace

CMD ["sleep", "infinity"]