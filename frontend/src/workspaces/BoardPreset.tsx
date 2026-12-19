const serial=['ESP32','ESP32-S2','ESP32-S3','ESP32-C3','ESP32-C6','ESP32-H2','ESP8266','STM32','Raspberry Pi Pico','Raspberry Pi Pico W','Raspberry Pi Pico 2','Raspberry Pi Pico 2 W','Arduino Nano','Arduino Uno','Arduino Mega','Teensy 4.1','Generic serial'];
const linux=['Raspberry Pi Zero 2 W','Raspberry Pi 3','Raspberry Pi 4','Raspberry Pi 5','Raspberry Pi Compute Module 4','Jetson Nano','Jetson Xavier NX','Jetson Orin Nano','Jetson Orin NX','BeagleBone Black','Generic Linux'];
export function BoardPreset({select}:{select:(name:string,source:'serial'|'udp'|'esp32'|'stm32')=>void}){
 return <label>Board preset <select value="" onChange={e=>{
  const name=e.target.value;
  if(name)select(name,linux.includes(name)?'udp':name==='STM32'?'stm32':name==='ESP32'?'esp32':'serial');
 }}>
 <option value="">Configure a board…</option>
 <optgroup label="USB serial · 115200 baud">{serial.map(name=><option key={name}>{name}</option>)}</optgroup>
 <optgroup label="Linux · UDP">{linux.map(name=><option key={name}>{name}</option>)}</optgroup>
 </select></label>
}
