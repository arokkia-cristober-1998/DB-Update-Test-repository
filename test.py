import anthropic
import os
from dotenv import load_dotenv
import os

load_dotenv()  # loads .env from current directory

key=os.getenv("ANTHROPIC_API_KEY")

client = anthropic.Anthropic(api_key=key)

message = client.messages.create(
    model="claude-haiku-4-5-20251001",
    max_tokens=10,
    messages=[{"role": "user", "content": "say hi"}]
)

print("✓ Key works!", message.content[0].text)