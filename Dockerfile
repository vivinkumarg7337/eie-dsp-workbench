FROM python:3.12-slim
WORKDIR /lab
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY experiments/examples.json experiments/examples.json
COPY plugins plugins
COPY backend backend
COPY py_dsp py_dsp
COPY acquisition acquisition
COPY matlab_engine matlab_engine
COPY octave_engine octave_engine
COPY cpp_core/include cpp_core/include
COPY frontend/dist frontend/dist
CMD ["python","-m","uvicorn","backend.server:app","--host","0.0.0.0","--port","8765"]
