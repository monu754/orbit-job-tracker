"""Download the quantized MiniLM encoder for local inference."""

from pathlib import Path

import httpx

folder = Path(".models")
folder.mkdir(exist_ok=True)
for path in ["tokenizer.json", "onnx/model_quantized.onnx"]:
    target = folder / Path(path).name
    if not target.exists():
        r = httpx.get(
            "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/" + path,
            follow_redirects=True,
            timeout=90,
        )
        r.raise_for_status()
        if len(r.content) < 100000:
            raise ValueError("Incomplete model")
        target.write_bytes(r.content)
    print(target, target.stat().st_size)
