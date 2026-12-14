export function deviceProfile() {
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 720
  const small = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4
  return {
    mobile, modest: small || mobile,
    pixels: small ? 1050000 : mobile ? 1550000 : 3000000,
    dpr: small ? 1.35 : mobile ? 1.75 : 2,
    particles: small || mobile ? 16200 : 27000,
    snow: small || mobile ? 1050 : 2050,
  }
}
