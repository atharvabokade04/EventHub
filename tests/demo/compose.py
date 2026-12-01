"""Build a narrated six-minute walkthrough from the tested browser journeys."""
import json
from pathlib import Path
import subprocess
import ctypes as C
import wave
import os
import espeakng_loader
import imageio_ffmpeg

ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
os.environ["ESPEAK_DATA_PATH"] = str(espeakng_loader.get_data_path())
speech = C.CDLL(str(espeakng_loader.get_library_path()))
# Synchronous retrieval sends all PCM to the callback before Synth returns.
rate = speech.espeak_Initialize(2, 0, os.fsencode(Path(espeakng_loader.get_data_path()).parent), 0)
if rate <= 0 or speech.espeak_SetVoiceByName(b"en-us") != 0:
    raise RuntimeError("Speech engine could not initialize")
speech.espeak_SetParameter(1, 132, 0)
def narrate(text, filename):
    with wave.open(filename, "wb") as audio:
        audio.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        @C.CFUNCTYPE(C.c_int, C.c_void_p, C.c_int, C.c_void_p)
        def capture(pcm, count, events):
            if pcm and count:
                audio.writeframesraw(C.string_at(pcm, count * 2))
            return 0
        speech.espeak_SetSynthCallback(capture)
        raw = text.encode("utf-8") + bytes(1)
        if speech.espeak_Synth(raw, C.c_size_t(len(raw)), 0, 1, 0, 1, None, None) != 0:
            raise RuntimeError("Speech generation failed")
        duration = audio.getnframes() / rate
        if duration < 1:
            raise RuntimeError("No narration received")
        return duration

from PIL import Image, ImageDraw, ImageFont

root = Path("demo-output")
chapters = json.loads((root/"chapters.json").read_text())
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 23)
segments = []
for index, chapter in enumerate(chapters):
    prefix = root / f"{index:02d}"
    screen = Image.new("RGB", (1360, 964), "#163d30")
    screen.paste(Image.open(chapter["file"]), (0, 0))
    ImageDraw.Draw(screen).text((34, 918), chapter["title"], fill="white", font=font)
    frame = str(prefix) + "-title.png"
    screen.save(frame)
    wav = str(prefix) + ".wav"
    seconds = narrate(chapter["narration"], wav)
    segment = str(prefix) + ".mp4"
    subprocess.run([ffmpeg,"-loglevel","error","-y","-loop","1","-framerate","2","-i",frame,"-i",wav,"-af","apad","-t",str(max(28,seconds+2)),"-c:v","libx264","-threads","2","-tune","stillimage","-pix_fmt","yuv420p","-c:a","aac",segment],check=True)
    segments.append("file '"+Path(segment).name+"'")
listing=root/"concat.txt"
listing.write_text("\n".join(segments))
subprocess.run([ffmpeg,"-loglevel","error","-y","-f","concat","-safe","0","-i",str(listing),"-c","copy","-movflags","+faststart","EventHub-Walkthrough.mp4"],check=True)
