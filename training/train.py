"""QLoRA fine-tune with Unsloth on an NVIDIA GPU, then export GGUF for Ollama."""
from unsloth import FastLanguageModel   # import unsloth first
import os
import shutil
from pathlib import Path
from datasets import load_dataset
from trl import SFTConfig, SFTTrainer
from common import HERE

BASE = "unsloth/Qwen2.5-7B-Instruct-bnb-4bit"
model, tokenizer = FastLanguageModel.from_pretrained(BASE, max_seq_length=4096, load_in_4bit=True)
model = FastLanguageModel.get_peft_model(
    model, r=16, lora_alpha=16, lora_dropout=0,
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    use_gradient_checkpointing="unsloth")

data = load_dataset("json", data_files={s: str(HERE / "data" / f"{s}.jsonl") for s in ("train", "val")})
data = data.map(lambda r: {"text": tokenizer.apply_chat_template(r["messages"], tokenize=False)},
                remove_columns=data["train"].column_names)

trainer = SFTTrainer(
    model=model, processing_class=tokenizer, train_dataset=data["train"], eval_dataset=data["val"],
    args=SFTConfig(dataset_text_field="text", num_train_epochs=int(os.environ.get("PF_EPOCHS", "3")),
                   per_device_train_batch_size=2, gradient_accumulation_steps=4, learning_rate=2e-4,
                   eval_strategy="epoch", logging_steps=10, save_strategy="no",
                   output_dir="checkpoints", report_to="none"))
trainer.train()

out = Path("out"); out.mkdir(exist_ok=True)
model.save_pretrained_gguf("export", tokenizer, quantization_method="q4_k_m")
gguf = max((p for p in Path(".").rglob("*.gguf") if "q4_k_m" in p.name.lower()), key=lambda p: p.stat().st_mtime)
shutil.move(gguf, out / "promptforge.gguf")
(out / "Modelfile").write_text('''FROM ./promptforge.gguf
TEMPLATE """{{- range .Messages }}<|im_start|>{{ .Role }}
{{ .Content }}<|im_end|>
{{ end }}<|im_start|>assistant
"""
PARAMETER stop <|im_end|>
PARAMETER temperature 0.2
''', encoding="utf-8")
print("Done: out/promptforge.gguf, out/Modelfile")
