from huggingface_hub import InferenceClient

# Initialize the client (optionally provide your Hugging Face access token)
""" client = InferenceClient(api_key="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")

# Example: Text Generation
output = client.text_generation(
    model="katanemo/Arch-Router-1.5B",
    prompt="What is the capital of Kenya?"
)

print(output)

completion = client.chat.completions.create(
    model="katanemo/Arch-Router-1.5B",
    messages=[
        {
            "role": "user",
            "content": "What is the capital of France?"
        }
    ],
) """

import os
from huggingface_hub import InferenceClient

client = InferenceClient(
    api_key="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",
)

# Test DeepSeek-R1 via HuggingFace free inference
print("Testing DeepSeek-R1 (free model)...")

completion = client.chat.completions.create(
    model="deepseek-ai/DeepSeek-R1",
    messages=[
        {
            "role": "system", 
            "content": "You are a helpful AI assistant. Provide clear, accurate answers."
        },
        {
            "role": "user",
            "content": "What is the capital of France? Please explain briefly."
        }
    ],
    max_tokens=500,
    temperature=0.7
)

print(completion.choices[0].message)
